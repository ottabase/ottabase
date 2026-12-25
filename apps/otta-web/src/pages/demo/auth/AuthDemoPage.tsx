/**
 * The sign-in demo: who the app thinks you are, what that lets you do, and what this browser holds of it. All of it is
 * the session of whoever is reading, a signed-out visitor included.
 */
import { DirectoryGroup, DirectoryRow } from '@/components/Directory';
import { initials } from '@/components/Person';
import { RelativeTime } from '@/components/RelativeTime';
import { useSession } from '@/lib/auth';
import { getCsrfToken } from '@/lib/auth-api';
import { AUTH_STORAGE_KEY, invalidateAuthSession } from '@ottabase/auth/react';
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
    Button,
    ConfirmDialog,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Input,
    Skeleton,
    StatusChip,
    Tag,
    cn,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { permissionMatches } from '@ottabase/utils/permissions';
import { Link } from '@tanstack/react-router';
import { Check, KeyRound, LogIn, LogOut, RefreshCw, UserPlus, UserRound, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';

const CURRENT_ORG_KEY = 'ottabase.current-org-id';
const TRY = ['posts:publish', 'media:upload', 'users:delete', 'platform:admin'];

const SESSION_CODE = `import { useSession } from '@/lib/auth';

const { user, isAuthenticated, refreshSession, logout } = useSession();`;

const checkCode = (permission: string) => `import { hasGrantedPermission } from '@ottabase/utils/permissions';

// The Worker asks the same function before it answers a request.
const allowed = hasGrantedPermission(user.permissions, '${permission}');`;

export function AuthDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Who somebody is, how long the app remembers them, and what they may do. This page reads your own session." />
            <WhoYouAre />
            <WhatYouMayDo />
            <WhatIsKeptHere />
            <div>
                <DirectoryGroup id="pages" label="The pages people see">
                    <DirectoryRow
                        to="/login"
                        icon={LogIn}
                        label="Sign in"
                        description="Password, email link, passkey or another account"
                    />
                    <DirectoryRow
                        to="/register"
                        icon={UserPlus}
                        label="Create an account"
                        description="A password that is judged while it is typed"
                    />
                    <DirectoryRow
                        to="/reset-password"
                        icon={KeyRound}
                        label="Choose a new password"
                        description="Where the link in the mail leads, an old link included"
                    />
                </DirectoryGroup>
            </div>
            <Facts
                items={[
                    {
                        title: 'Out of reach of the page',
                        text: 'The session is a cookie no script can read, so a bad one cannot carry it away.',
                    },
                    {
                        title: 'Ended means ended',
                        text: 'Each session is on record at the server. Sign one out and its cookie is worth nothing.',
                    },
                    {
                        title: 'Rights follow at once',
                        text: 'Roles are kept at the server, not in the cookie. Take one away and nobody has to sign in again.',
                    },
                    {
                        title: 'Guessing gets slow',
                        text: 'Ten wrong passwords and the account waits a quarter of an hour.',
                    },
                    {
                        title: 'A second step',
                        text: 'An authenticator app or a passkey, for one person or for a whole organization.',
                    },
                    {
                        title: 'A reset gives nothing away',
                        text: 'Asking for a link sounds the same whether or not the address has an account.',
                    },
                ]}
            />
        </div>
    );
}

function WhoYouAre() {
    const { session, user, isAuthenticated, isInitialized, isLoading, refreshSession, logout } = useSession();
    const [refreshing, setRefreshing] = useState(false);
    const [readAt, setReadAt] = useState<number | null>(null);
    const loading = !isInitialized || (isLoading && !session);
    const roles = (user?.roles as string[] | undefined) ?? [];

    const refresh = async () => {
        setRefreshing(true);
        await refreshSession();
        setRefreshing(false);
        setReadAt(Date.now());
    };

    return (
        <Stage
            title="Who the app thinks you are"
            description={
                isAuthenticated
                    ? 'What a person sees, and what your code gets.'
                    : 'You are signed out, and that is an answer too.'
            }
            bleed
            code={SESSION_CODE}
            controls={
                <>
                    <Button variant="outline" size="sm" loading={refreshing} onClick={() => void refresh()}>
                        <RefreshCw className="draw-line" />
                        Ask the server again
                    </Button>
                    {isAuthenticated && (
                        <Button variant="outline" size="sm" onClick={() => void logout()}>
                            <LogOut className="draw-line" />
                            Log out
                        </Button>
                    )}
                    <span role="status" className="text-sm text-muted-foreground">
                        {readAt && !refreshing && (
                            <>
                                Read <RelativeTime value={readAt} />
                            </>
                        )}
                    </span>
                </>
            }
        >
            <div className="flex flex-col lg:flex-row">
                <div className="flex min-w-0 flex-1 flex-col gap-7 p-5 sm:p-8">
                    {loading ? (
                        <div className="flex items-center gap-4" aria-busy="true" aria-label="Loading">
                            <Skeleton className="size-14 rounded-full" />
                            <div className="flex flex-col gap-2">
                                <Skeleton className="h-5 w-40" />
                                <Skeleton className="h-4 w-52" />
                            </div>
                        </div>
                    ) : isAuthenticated && user ? (
                        <>
                            <div className="flex items-center gap-4">
                                <Avatar className="size-14">
                                    {user.image && <AvatarImage src={user.image} alt="" className="object-cover" />}
                                    <AvatarFallback className="font-heading text-lg font-semibold">
                                        {initials(user)}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="flex min-w-0 flex-col gap-0.5">
                                    <p className="truncate font-heading text-xl font-semibold tracking-[-0.03em]">
                                        {user.name || 'No name yet'}
                                    </p>
                                    <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                                </div>
                            </div>
                            <DataList>
                                <DataListItem>
                                    <DataListLabel>Email</DataListLabel>
                                    <DataListValue>
                                        <StatusChip tone={user.emailVerified ? 'green' : 'amber'}>
                                            {user.emailVerified ? 'Verified' : 'Not verified'}
                                        </StatusChip>
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Session ends</DataListLabel>
                                    <DataListValue>
                                        <RelativeTime value={session?.expires} fallback="Not known" />
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Roles</DataListLabel>
                                    <DataListValue className="flex flex-wrap gap-1.5">
                                        {roles.length ? roles.map((role) => <Tag key={role}>{role}</Tag>) : 'None'}
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Organization</DataListLabel>
                                    <DataListValue className="min-w-0 break-all font-mono text-[0.8125rem]">
                                        {user.organizationId ?? 'None'}
                                    </DataListValue>
                                </DataListItem>
                            </DataList>
                        </>
                    ) : (
                        <div className="flex flex-col items-start gap-5">
                            <span className="flex size-14 items-center justify-center rounded-full border border-dashed border-input text-muted-foreground">
                                <UserRound className="size-6" aria-hidden="true" />
                            </span>
                            <div className="flex flex-col gap-1">
                                <p className="font-heading text-xl font-semibold tracking-[-0.03em]">
                                    Nobody in particular
                                </p>
                                <p className="max-w-[44ch] text-sm leading-relaxed text-muted-foreground">
                                    A visitor without a session. Sign in and this fills with your name, your roles and
                                    how long you stay signed in.
                                </p>
                            </div>
                            <Button asChild>
                                <Link to="/login">Sign in</Link>
                            </Button>
                        </div>
                    )}
                </div>
                <div
                    data-brand-scope="terminal"
                    className="flex min-w-0 flex-[1.1] flex-col border-t bg-background font-mono text-[0.8125rem] leading-relaxed text-foreground lg:border-l lg:border-t-0"
                >
                    <p className="border-b px-5 py-3 text-muted-foreground">GET /api/auth/session</p>
                    <div
                        role="region"
                        tabIndex={0}
                        aria-label="Your session"
                        className="max-h-96 overflow-auto whitespace-pre p-5"
                    >
                        {JSON.stringify(session, null, 2)}
                    </div>
                </div>
            </div>
        </Stage>
    );
}

function WhatYouMayDo() {
    const { user } = useSession();
    const held = (user?.permissions as string[] | undefined) ?? [];
    const [asked, setAsked] = useState(TRY[0]);
    const question = asked.trim();
    const through = question ? held.find((permission) => permissionMatches(permission, question)) : undefined;

    return (
        <Stage
            title="May you?"
            description="Ask for any permission. The one that lets you in lights up below."
            bleed
            code={checkCode(question || 'posts:publish')}
            language="typescript"
        >
            <div className="flex flex-col gap-7 p-5 sm:p-8">
                <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-x-5 gap-y-3 sm:flex-row sm:items-center">
                        <Input
                            aria-label="Permission"
                            value={asked}
                            spellCheck={false}
                            autoCapitalize="off"
                            onChange={(event) => setAsked(event.target.value)}
                            className="h-11 font-mono text-base sm:w-72"
                        />
                        <p role="status" className="flex min-h-6 items-center gap-2 text-[0.9375rem]">
                            {!question ? (
                                <span className="text-muted-foreground">Type one, like posts:publish.</span>
                            ) : through ? (
                                <>
                                    <Check
                                        key={question}
                                        className="draw-in size-5 shrink-0 text-success-text"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Yes, through <code className="font-mono text-sm">{through}</code>
                                    </span>
                                </>
                            ) : (
                                <>
                                    <X className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                    <span>No, nothing you hold covers it</span>
                                </>
                            )}
                        </p>
                    </div>
                    <div className="-ml-3 flex flex-wrap items-center gap-x-1.5">
                        {TRY.map((permission) => (
                            <Button
                                key={permission}
                                variant="ghost"
                                size="sm"
                                aria-pressed={question === permission}
                                className="font-mono text-[0.8125rem] font-normal text-muted-foreground aria-pressed:text-foreground"
                                onClick={() => setAsked(permission)}
                            >
                                {permission}
                            </Button>
                        ))}
                    </div>
                </div>
                <div className="flex flex-col gap-3 border-t pt-5">
                    <h3 className="text-sm font-medium">
                        {held.length ? `You hold ${held.length}` : 'You hold none. A signed-out visitor never does.'}
                    </h3>
                    {held.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5">
                            {held.map((permission) => (
                                <li
                                    key={permission}
                                    className={cn(
                                        'rounded-md border bg-card px-2 py-1 font-mono text-[0.8125rem] text-muted-foreground transition-colors duration-normal ease-theme',
                                        permission === through && 'border-accent-line bg-accent text-accent-foreground',
                                    )}
                                >
                                    {permission}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </Stage>
    );
}

type Kept = Record<string, string | null>;

function readKept(): Kept {
    try {
        return {
            [AUTH_STORAGE_KEY]: localStorage.getItem(AUTH_STORAGE_KEY),
            [CURRENT_ORG_KEY]: localStorage.getItem(CURRENT_ORG_KEY),
        };
    } catch {
        return { [AUTH_STORAGE_KEY]: 'unavailable', [CURRENT_ORG_KEY]: 'unavailable' };
    }
}

function WhatIsKeptHere() {
    const [kept, setKept] = useState<Kept | null>(null);
    const [asking, setAsking] = useState(false);
    const [token, setToken] = useState<string | null>(null);
    const [fetching, setFetching] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const fetchToken = async () => {
        setFetching(true);
        setError(null);
        try {
            setToken(await getCsrfToken());
        } catch {
            setError('The token did not come. Try again.');
        } finally {
            setFetching(false);
        }
    };

    const clear = () => {
        try {
            invalidateAuthSession();
            localStorage.removeItem(CURRENT_ORG_KEY);
        } catch {
            // Storage is blocked: there is nothing to clear
        }
        setKept(readKept());
    };

    return (
        <section className="flex flex-col gap-5">
            <div className="flex flex-col gap-1">
                <h2 className="text-xl font-semibold tracking-[-0.03em]">What this browser keeps</h2>
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    Three things. Only the first one says who you are.
                </p>
            </div>
            <ol className="flex flex-col divide-y border-t">
                <KeptRow
                    title="The session cookie"
                    text="Sent with every request and hidden from the page. There is nothing here to show, and that is the point."
                />
                <KeptRow
                    title="A copy, to draw the page sooner"
                    text="Your name and picture as last seen, and the organization you chose. The server never trusts it."
                    action={
                        <>
                            <Button variant="outline" size="sm" onClick={() => setKept(kept ? null : readKept())}>
                                {kept ? 'Hide it' : 'Show it'}
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
                                Clear it
                            </Button>
                        </>
                    }
                >
                    {kept && <CodeBlock code={JSON.stringify(kept, null, 2)} language="json" maxHeight="16rem" />}
                </KeptRow>
                <KeptRow
                    title="A token against forged requests"
                    text="Anything that changes something must echo it. Another site cannot read it, so it cannot act for you. The app's API client does this by itself."
                    action={
                        <Button variant="outline" size="sm" loading={fetching} onClick={() => void fetchToken()}>
                            {token ? 'Get another' : 'Get one'}
                        </Button>
                    }
                >
                    {token && <CodeBlock code={token} language="text" filename="GET /api/auth/csrf" />}
                    {error && (
                        <p role="alert" className="text-sm text-destructive-text">
                            {error}
                        </p>
                    )}
                </KeptRow>
            </ol>
            <ConfirmDialog
                open={asking}
                onOpenChange={setAsking}
                tone="destructive"
                title="Clear the copy in this browser?"
                description="This page forgets who you are until it asks the server again. Your session itself stays as it is."
                confirmLabel="Clear it"
                onConfirm={clear}
            />
        </section>
    );
}

function KeptRow({
    title,
    text,
    action,
    children,
}: {
    title: string;
    text: string;
    action?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <li className="flex flex-col gap-4 py-5">
            <div className="flex flex-col gap-x-8 gap-y-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                    <h3 className="text-[0.9375rem] font-semibold tracking-[-0.015em]">{title}</h3>
                    <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">{text}</p>
                </div>
                {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
            </div>
            {children}
        </li>
    );
}
