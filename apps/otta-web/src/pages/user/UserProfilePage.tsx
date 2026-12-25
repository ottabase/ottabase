/**
 * /profile: who you are to the app, and what you let act for you. Every part saves itself and says so beside its heading;
 * there is no Save button to miss. How you sign in is on /security.
 */
import { InlineName } from '@/components/InlineName';
import { initials } from '@/components/Person';
import { RelativeTime } from '@/components/RelativeTime';
import { SettingsPage } from '@/components/SettingsPage';
import { api, isApiError } from '@/lib/api';
import { useSession, type User as SessionUser } from '@/lib/auth';
import { requestEmailVerification } from '@/lib/auth-api';
import { MEDIA_LIBRARY_ENABLED } from '@/ottabase/config';
import { PACKAGES_ENABLED } from '@/ottabase/config'; // otta:only ottaai mcp oauth-server
import {
    Alert,
    AlertDescription,
    Button,
    CopyButton,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    PageSection,
    Skeleton,
    StatusChip,
} from '@ottabase/ui';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Link } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { AgentAccessCard } from './AgentAccessCard'; // otta:only mcp
import { AiPersonalProviders } from './AiPersonalProviders'; // otta:only ottaai
import { ConnectedAppsCard } from './ConnectedAppsCard'; // otta:only oauth-server
import { LanguageRegionCard } from './LanguageRegionCard';
import { ProfileAvatar } from './ProfileAvatar';
import { SavedMark, useSaved } from './SavedMark';

interface LinkedAccountRecord {
    provider: string;
    type: string;
    createdAt?: number | null;
}

interface UserProfileRecord {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
    timezone?: string | null;
    locale?: string | null;
    emailVerified?: number | null;
    createdAt?: number | null;
    updatedAt?: number | null;
    linkedAccounts?: LinkedAccountRecord[];
}

/** The other ways this account signs in. "Did not load" is not "none". */
type LinkedAccounts = LinkedAccountRecord[] | 'loading' | 'failed';

/** What a person can change here, one at a time. */
type ProfileChange = { name: string } | { timezone: string | null } | { locale: string | null };

/** The parts of a stored profile the session keeps a copy of. */
const SESSION_FIELDS = [
    'name',
    'email',
    'image',
    'timezone',
    'locale',
    'emailVerified',
    'createdAt',
    'updatedAt',
] as const;

const NAME_MAX_LENGTH = 120;
const PROVIDER_NAMES: Record<string, string> = {
    google: 'Google',
    github: 'GitHub',
    discord: 'Discord',
    'azure-ad': 'Microsoft',
    auth0: 'Auth0',
};

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const deviceLocale = () => navigator.language || 'en-US';

/** What the server says is wrong with one field, else its message. */
function reasonFor(error: unknown, field: string): string {
    if (!isApiError(error)) return 'It was not saved. Try again.';
    return error.fieldErrors?.[field]?.[0] ?? error.message;
}

export function UserProfilePage() {
    const { user, updateUser, refreshSession } = useSession();
    const [linkedAccounts, setLinkedAccounts] = useState<LinkedAccounts>('loading');
    // The choice on screen while (and after) it is saved; until then what the session or this device says
    const [region, setRegion] = useState<{ locale?: string; timezone?: string }>({});
    const [regionErrors, setRegionErrors] = useState<{ locale?: string; timezone?: string }>({});
    const [nameError, setNameError] = useState<string | null>(null);
    const nameSaved = useSaved();
    const [regionField, setRegionField] = useState<'locale' | 'timezone'>('locale');
    const regionSaved = useSaved();
    const userId = user?.id;

    const locale = region.locale ?? (asText(user?.locale) || deviceLocale());
    const timezone = region.timezone ?? (asText(user?.timezone) || deviceTimezone());

    // The session is a snapshot; the profile has the linked accounts, and the preferences as they are stored.
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        api<UserProfileRecord>('/api/users/me')
            .then((profile) => {
                if (cancelled || !profile) return;
                setLinkedAccounts(profile.linkedAccounts ?? []);
                const stored: Partial<SessionUser> = {};
                if (profile.timezone) stored.timezone = profile.timezone;
                if (profile.locale) stored.locale = profile.locale;
                if (Object.keys(stored).length > 0) updateUser(stored);
            })
            .catch((error) => {
                console.error('Failed to load profile', error);
                if (!cancelled) setLinkedAccounts('failed');
            });
        return () => {
            cancelled = true;
        };
    }, [updateUser, userId]);

    /** Store one change. The answer goes into the session, which lib/auth.ts hands to the formatters and to i18n. */
    const store = useCallback(
        async (change: ProfileChange) => {
            const stored = await api<UserProfileRecord>('/api/users/me', { method: 'PATCH', body: change });
            const snapshot = Object.fromEntries(
                SESSION_FIELDS.filter((field) => stored[field] !== undefined).map((field) => [field, stored[field]]),
            );
            updateUser(snapshot as Partial<SessionUser>);
            if (stored.linkedAccounts) setLinkedAccounts(stored.linkedAccounts);
            await refreshSession();
        },
        [updateUser, refreshSession],
    );

    const saveName = (name: string) => {
        setNameError(null);
        return nameSaved.run(
            () => store({ name }),
            (error) => {
                setNameError(reasonFor(error, 'name'));
                // The name field opens again with what was typed
                throw error;
            },
        );
    };

    const saveRegion = (field: 'locale' | 'timezone', value: string) => {
        const before = region[field];
        setRegionField(field);
        setRegion((prev) => ({ ...prev, [field]: value }));
        setRegionErrors((prev) => ({ ...prev, [field]: undefined }));
        void regionSaved.run(
            () => store({ [field]: value || null } as ProfileChange),
            (error) => {
                // Not stored: show again what is
                setRegion((prev) => ({ ...prev, [field]: before }));
                setRegionErrors((prev) => ({ ...prev, [field]: reasonFor(error, field) }));
            },
        );
    };

    if (!user) return null;

    return (
        <SettingsPage
            title="Profile"
            description="Your picture, your name and how the app writes to you. Changes save themselves."
        >
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7">
                <ProfileAvatar
                    image={user.image}
                    initials={initials(user)}
                    onChange={(image) => {
                        updateUser({ image });
                        void refreshSession();
                    }}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-3">
                        <InlineName
                            value={user.name || null}
                            placeholder="Add your name"
                            label="Your name"
                            maxLength={NAME_MAX_LENGTH}
                            pending={nameSaved.state === 'saving'}
                            onSave={saveName}
                            className="font-heading text-2xl font-semibold tracking-[-0.035em] sm:text-3xl"
                        />
                        <SavedMark state={nameSaved.state === 'saving' ? 'idle' : nameSaved.state} />
                    </div>
                    {/* The reason takes the place of the line, so nothing moves */}
                    {nameError ? (
                        <p role="alert" className="text-sm text-destructive-text">
                            {nameError}
                        </p>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            Others see your name and picture beside what you write and do.
                        </p>
                    )}
                </div>
            </div>

            <EmailSection email={user.email ?? ''} verified={Boolean(user.emailVerified)} accounts={linkedAccounts} />

            <LanguageRegionCard
                locale={locale}
                timezone={timezone}
                onChange={saveRegion}
                saved={{ field: regionField, state: regionSaved.state }}
                errors={regionErrors}
            />

            {/* otta:begin ottaai */}
            {/* AI providers — personal keys. Dormant unless the ottaai package is enabled. */}
            {PACKAGES_ENABLED.ottaai ? <AiPersonalProviders /> : null}
            {/* otta:end ottaai */}

            {/* otta:begin mcp */}
            {/* Agent access: a key an AI agent uses to read this app as you. */}
            {PACKAGES_ENABLED.mcp ? <AgentAccessCard /> : null}
            {/* otta:end mcp */}

            {/* otta:begin oauth-server */}
            {/* Connected apps: the AI apps this person allowed with "Connect", and disconnecting them. */}
            {PACKAGES_ENABLED['oauth-server'] ? <ConnectedAppsCard /> : null}
            {/* otta:end oauth-server */}

            <PageSection split title="Your account" description="For support, and for finding what is yours.">
                <DataList>
                    <DataListItem className="items-center">
                        <DataListLabel>User ID</DataListLabel>
                        <DataListValue className="flex min-w-0 items-center gap-1">
                            <code className="truncate font-mono text-[0.8125rem]">{user.id}</code>
                            <CopyButton value={user.id} label="user ID" className="size-8" />
                        </DataListValue>
                    </DataListItem>
                    <DataListItem>
                        <DataListLabel>Member since</DataListLabel>
                        <DataListValue>
                            {user.createdAt ? formatDateForUser(user.createdAt, 'date') : 'Not known'}
                        </DataListValue>
                    </DataListItem>
                    {MEDIA_LIBRARY_ENABLED && (
                        <DataListItem>
                            <DataListLabel>Your files</DataListLabel>
                            <DataListValue>
                                <Link to="/media-library" className="link-line rounded-sm font-medium">
                                    Open the media library
                                </Link>
                            </DataListValue>
                        </DataListItem>
                    )}
                </DataList>
            </PageSection>
        </SettingsPage>
    );
}

/** The address, whether it is verified, and the other ways this account signs in. */
function EmailSection({ email, verified, accounts }: { email: string; verified: boolean; accounts: LinkedAccounts }) {
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [error, setError] = useState<string | null>(null);

    const sendLink = async () => {
        setStatus('sending');
        setError(null);
        const result = await requestEmailVerification(email).catch((failure: unknown) => ({
            success: false,
            error: failure instanceof Error ? failure.message : undefined,
        }));
        if (result.success) setStatus('sent');
        else {
            setStatus('idle');
            setError(result.error || 'The link was not sent. Try again.');
        }
    };

    return (
        <PageSection
            split
            title="Email and sign-in"
            description={
                <>
                    Password, two-factor and passkeys are on the{' '}
                    <Link
                        to="/security"
                        className="rounded-sm font-medium text-foreground underline decoration-input underline-offset-4"
                    >
                        security page
                    </Link>
                    .
                </>
            }
        >
            <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <span className="min-w-0 break-all text-[0.9375rem] font-medium">{email}</span>
                        {verified ? (
                            <span className="text-sm text-muted-foreground">Verified</span>
                        ) : (
                            <StatusChip tone="amber">Not verified</StatusChip>
                        )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                        You sign in with it, and mail from the app goes there. It cannot be changed here yet.
                    </p>
                </div>

                {!verified && (
                    <Alert variant="warning">
                        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                            <span role="status">
                                {status === 'sent'
                                    ? 'A link is on its way. Open it to verify this address.'
                                    : 'Verify this address to use everything the app has.'}
                            </span>
                            {status !== 'sent' && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    loading={status === 'sending'}
                                    onClick={() => void sendLink()}
                                >
                                    Send me the link
                                </Button>
                            )}
                        </AlertDescription>
                    </Alert>
                )}
                {error && (
                    <p role="alert" className="text-sm text-destructive-text">
                        {error}
                    </p>
                )}

                {accounts === 'loading' ? (
                    <Skeleton className="h-5 w-64" aria-label="Loading linked accounts" />
                ) : accounts === 'failed' ? (
                    <p className="text-sm text-destructive-text">
                        The accounts linked to it did not load. Reload the page to see them.
                    </p>
                ) : accounts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No Google, GitHub or other account is linked to it.</p>
                ) : (
                    <ul className="divide-y border-y">
                        {accounts.map((account) => (
                            <li
                                key={`${account.provider}-${account.createdAt ?? ''}`}
                                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 text-sm"
                            >
                                <span className="font-medium">
                                    {PROVIDER_NAMES[account.provider] ?? account.provider}
                                </span>
                                <span className="text-muted-foreground">
                                    {account.createdAt ? (
                                        <>
                                            Linked <RelativeTime value={account.createdAt} />
                                        </>
                                    ) : (
                                        'Linked'
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </PageSection>
    );
}
