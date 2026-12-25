// ============================================================
// /oauth/authorize: the consent page of the app's OAuth server (ottabase/packages/oauth-server.ts)
// ============================================================
// An MCP client (Claude, ChatGPT, Cursor) sends the person here. The page asks the server what
// the request is (`GET /api/oauth/authorize/request`), shows who is asking and for what, and
// posts the decision with the CSRF token. The server validates everything again; the page only
// shows and asks. Either answer ends with the browser sent back to the client.
// ============================================================

import { AppMark } from '@/components/AppMark';
import { AuthFrame } from '@/components/auth/AuthFrame';
import { api, isApiError } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { getCsrfToken } from '@/lib/auth-api';
import { APP_NAME } from '@/ottabase/config';
import {
    Alert,
    AlertDescription,
    Button,
    Checkbox,
    Field,
    FieldLabel,
    Label,
    NativeSelect,
    NativeSelectOption,
    Skeleton,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { BadgeCheck, Check, ShieldQuestion, TriangleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

interface ConsentRequest {
    client: { id: string; name: string; host: string | null; kind: 'metadata-document' | 'registered' };
    redirectHost: string;
    loopbackRedirect: boolean;
    scopes: Array<{ name: string; description: string; required: boolean }>;
    organizations: Array<{ id: string; name: string }>;
}

/** A request the server refuses but could report to the client: shown here, followed only on a click. */
interface Refusal {
    message: string;
    returnTo: string;
    returnHost: string;
}

type Answer = { data: ConsentRequest | { refused: Refusal } };

/**
 * What a grant never opens, whatever is ticked: a token reaches the records an app lists for agents (`agentModels` in
 * ottabase/packages/mcp.ts), inside one organization, with the person's own permissions there. Every route about signing in
 * takes a browser session only.
 */
const NEVER = [
    'See or change your password, two-factor or sessions',
    'Open the records of another organization of yours',
    'Do anything there that you could not do yourself',
];

const leave = (to: string) => window.location.assign(to);

/**
 * The Worker refuses frames with headers on the exact path; this is the page's own backstop for
 * any spelling of the path (case, encoding) that reaches the SPA router without them. A framed
 * Allow button can be clicked for someone who cannot see what they agree to.
 */
function isFramed(): boolean {
    try {
        return window.self !== window.top;
    } catch {
        return true; // A cross-origin top that refuses the comparison is a frame.
    }
}

export function OAuthConsentPage() {
    const query = useMemo(() => new URLSearchParams(window.location.search), []);
    const [request, setRequest] = useState<ConsentRequest | null>(null);
    const [refused, setRefused] = useState<Refusal | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [organizationId, setOrganizationId] = useState('');
    const [granted, setGranted] = useState<string[]>([]);
    const [sending, setSending] = useState<'allow' | 'deny' | null>(null);
    const [aboutToAllow, setAboutToAllow] = useState(false);
    const { user } = useSession();

    useEffect(() => {
        api<Answer>(`/api/oauth/authorize/request?${query.toString()}`)
            .then(({ data }) => {
                // Never leave without a click: anyone can register a client, so following this
                // on load would turn the page into a redirector to any address.
                if ('refused' in data) return setRefused(data.refused);
                setRequest(data);
                setOrganizationId(data.organizations[0]?.id ?? '');
                // The required scopes only, unless the person ticks more: the same default as a
                // key from the profile. The server grants the required ones whatever is sent.
                const required = data.scopes.filter((scope) => scope.required).map((scope) => scope.name);
                const names = data.scopes.map((scope) => scope.name);
                setGranted(required.length ? required : names.includes('read') ? ['read'] : names);
            })
            .catch((err) => setError(isApiError(err) ? err.message : 'The request could not be read.'));
    }, [query]);

    const decide = async (approve: boolean) => {
        setSending(approve ? 'allow' : 'deny');
        setError(null);
        try {
            const { data } = await api<{ data: { redirectTo: string } }>('/api/oauth/authorize', {
                method: 'POST',
                body: {
                    ...Object.fromEntries(query),
                    organizationId,
                    approve,
                    grantedScopes: granted,
                    csrf: await getCsrfToken(),
                },
            });
            leave(data.redirectTo);
        } catch (err) {
            setError(isApiError(err) ? err.message : 'Your answer was not sent. Try again.');
            setSending(null);
        }
    };

    if (isFramed()) {
        return (
            <AuthFrame
                title="Open this in its own tab"
                description="This page cannot run inside another page. You could not be sure what you agree to."
            >
                {null}
            </AuthFrame>
        );
    }

    if (refused) {
        return (
            <AuthFrame title="This connection cannot go ahead" description={refused.message}>
                <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
                    Nothing was shared. Close this page, or go back to{' '}
                    <strong className="font-medium text-foreground">{refused.returnHost}</strong>, which asked for the
                    connection.
                </p>
                <Button
                    variant="outline"
                    size="lg"
                    className="w-full text-[0.9375rem]"
                    onClick={() => leave(refused.returnTo)}
                >
                    Back to {refused.returnHost}
                </Button>
            </AuthFrame>
        );
    }

    if (!request) {
        // "client_id is required": true, and no use to the person reading it. Whoever made the app can use it, so it stays.
        const incomplete = /^\w+ is required/.test(error ?? '');
        return error ? (
            <AuthFrame
                title="This request cannot be read"
                description={incomplete ? 'The app that sent you left something out.' : error}
            >
                <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
                    Nothing was shared. Start the connection again from that app. If it fails once more, tell the people
                    who make it{incomplete ? ' what is missing:' : '.'}
                    {incomplete && (
                        <code className="mt-2 block font-mono text-[0.8125rem] text-foreground">{error}</code>
                    )}
                </p>
                <Button asChild variant="outline" size="lg" className="w-full text-[0.9375rem]">
                    <Link to="/">Back home</Link>
                </Button>
            </AuthFrame>
        ) : (
            <AuthFrame title="Reading the request" description="One moment.">
                <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
                    <Skeleton className="h-12" />
                    <Skeleton className="h-24" />
                    <Skeleton className="h-11" />
                </div>
            </AuthFrame>
        );
    }

    const { client, scopes, organizations } = request;
    return (
        <AuthFrame
            title={`Connect ${client.name}?`}
            description={`It would act as you in ${APP_NAME}.`}
            footer={user?.email ? <>You are signed in as {user.email}.</> : undefined}
        >
            <div className="flex flex-col gap-3">
                {/* Who asks, and what for: two things and the line that would join them */}
                <div aria-hidden="true" className="flex items-center">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border bg-card font-heading text-lg font-semibold shadow-xs">
                        {client.name.trim().charAt(0).toUpperCase() || '?'}
                    </span>
                    <span className="relative flex-1 border-t-2 border-dashed border-input">
                        <span
                            className="absolute -top-0.5 left-0 h-0.5 w-full origin-left scale-x-0 bg-primary transition-transform duration-slow ease-theme data-[joined]:scale-x-100"
                            data-joined={aboutToAllow || sending === 'allow' || undefined}
                        />
                    </span>
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border bg-card shadow-xs">
                        <AppMark />
                    </span>
                </div>
                <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
                    {client.host ? (
                        <BadgeCheck className="mt-0.5 size-4 shrink-0 text-success-text" aria-hidden="true" />
                    ) : (
                        <ShieldQuestion className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden="true" />
                    )}
                    <span className="min-w-0 break-words">
                        {client.host ? (
                            <>
                                <strong className="font-medium text-foreground">{client.host}</strong> vouches for this
                                name.
                            </>
                        ) : (
                            'This app registered itself. Its name is not verified.'
                        )}{' '}
                        Your answer goes to{' '}
                        <strong className="font-medium text-foreground">{request.redirectHost}</strong>.
                    </span>
                </p>
            </div>

            {request.loopbackRedirect && (
                <Alert variant="warning">
                    <TriangleAlert />
                    <AlertDescription>
                        It returns to a program on this computer. Allow it only if you just started the connection
                        yourself.
                    </AlertDescription>
                </Alert>
            )}

            <div className="flex flex-col gap-5 border-t pt-5">
                <Said title="It may">
                    {scopes.map((scope) =>
                        scope.required ? (
                            // A required scope is granted whatever is sent, so there is nothing here to untick
                            <Line key={scope.name} icon={<Check className="size-4 text-success-text" />}>
                                {scope.description}
                            </Line>
                        ) : (
                            <li key={scope.name} className="flex items-start gap-2.5">
                                <Checkbox
                                    id={`scope-${scope.name}`}
                                    checked={granted.includes(scope.name)}
                                    disabled={sending !== null}
                                    onCheckedChange={(on) =>
                                        setGranted((prev) =>
                                            on === true
                                                ? [...prev, scope.name]
                                                : prev.filter((name) => name !== scope.name),
                                        )
                                    }
                                    className="mt-0.5"
                                />
                                <Label htmlFor={`scope-${scope.name}`} className="text-sm font-normal leading-relaxed">
                                    {scope.description}
                                </Label>
                            </li>
                        ),
                    )}
                </Said>
                <Said title="It can never">
                    {NEVER.map((text) => (
                        <Line key={text} icon={<X className="size-4 text-faint-foreground" />}>
                            <span className="text-muted-foreground">{text}</span>
                        </Line>
                    ))}
                </Said>
            </div>

            <Field className="gap-1.5">
                <FieldLabel htmlFor="oauth-organization">In this organization</FieldLabel>
                <NativeSelect
                    id="oauth-organization"
                    value={organizationId}
                    disabled={sending !== null}
                    onChange={(event) => setOrganizationId(event.target.value)}
                    className="h-11 w-full"
                >
                    {organizations.map((org) => (
                        <NativeSelectOption key={org.id} value={org.id}>
                            {org.name}
                        </NativeSelectOption>
                    ))}
                </NativeSelect>
            </Field>

            {error && (
                <p role="alert" className="text-sm text-destructive-text">
                    {error}
                </p>
            )}

            <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2.5">
                    <Button
                        variant="outline"
                        size="lg"
                        className="text-[0.9375rem]"
                        loading={sending === 'deny'}
                        disabled={sending !== null}
                        onClick={() => void decide(false)}
                    >
                        Deny
                    </Button>
                    <Button
                        size="lg"
                        className="text-[0.9375rem]"
                        loading={sending === 'allow'}
                        disabled={sending !== null || !organizationId || !granted.length}
                        // The line above closes while the hand is on it: this is the button that joins the two
                        onPointerEnter={() => setAboutToAllow(true)}
                        onPointerLeave={() => setAboutToAllow(false)}
                        onFocus={() => setAboutToAllow(true)}
                        onBlur={() => setAboutToAllow(false)}
                        onClick={() => void decide(true)}
                    >
                        Allow
                    </Button>
                </div>
                <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                    You can disconnect it at any time from your profile.
                </p>
            </div>
        </AuthFrame>
    );
}

function Said({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-2.5">
            <h2 className="text-sm font-semibold">{title}</h2>
            <ul className="flex flex-col gap-2 text-sm leading-relaxed">{children}</ul>
        </div>
    );
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
    return (
        <li className="flex items-start gap-2.5">
            <span aria-hidden="true" className="mt-0.5 shrink-0">
                {icon}
            </span>
            {children}
        </li>
    );
}
