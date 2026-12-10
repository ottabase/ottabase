// ============================================================
// /oauth/authorize: the consent page of the app's OAuth server (ottabase/packages/oauth-server.ts)
// ============================================================
// An MCP client (Claude, ChatGPT, Cursor) sends the person here. The page asks the server what
// the request is (`GET /api/oauth/authorize/request`), shows who is asking and for what, and
// posts the decision with the CSRF token. The server validates everything again; the page only
// shows and asks. Either answer ends with the browser sent back to the client.
// ============================================================

import { api, isApiError } from '@/lib/api';
import { getCsrfToken } from '@/lib/auth-api';
import { APP_NAME } from '@/ottabase/config';
import {
    Button,
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    Checkbox,
    Label,
    NativeSelect,
    NativeSelectOption,
} from '@ottabase/ui';
import { useEffect, useMemo, useState } from 'react';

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
    const [sending, setSending] = useState(false);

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
            .catch((err) => setError(isApiError(err) ? err.message : 'This request could not be read'));
    }, [query]);

    const decide = async (approve: boolean) => {
        setSending(true);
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
            setError(isApiError(err) ? err.message : 'The answer could not be sent');
            setSending(false);
        }
    };

    if (isFramed()) {
        return (
            <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
                <Card className="w-full max-w-md">
                    <CardContent className="py-10 text-center text-sm text-muted-foreground">
                        This page cannot run inside another page. Open it in its own tab.
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
            <Card className="w-full max-w-md">
                {refused ? (
                    <>
                        <CardHeader>
                            <CardTitle>This connection request cannot go ahead</CardTitle>
                            <CardDescription>{refused.message}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <p className="text-sm text-muted-foreground">
                                Nothing was shared. You can close this page, or go back to{' '}
                                <strong>{refused.returnHost}</strong>, which asked for the connection.
                            </p>
                            <div className="flex justify-end">
                                <Button variant="outline" onClick={() => leave(refused.returnTo)}>
                                    Back to {refused.returnHost}
                                </Button>
                            </div>
                        </CardContent>
                    </>
                ) : !request ? (
                    <CardContent className="py-10 text-center text-sm text-muted-foreground">
                        {error ?? 'Reading the request...'}
                    </CardContent>
                ) : (
                    <>
                        <CardHeader>
                            <CardTitle>
                                Connect {request.client.name} to {APP_NAME}?
                            </CardTitle>
                            <CardDescription>
                                {request.client.host
                                    ? `${request.client.host} vouches for this name. `
                                    : 'This app registered itself; its name is not verified. '}
                                After you agree, it is sent back to <strong>{request.redirectHost}</strong>.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-5">
                            {request.loopbackRedirect ? (
                                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                                    It returns to a program on this computer. Agree only if you just started the
                                    connection yourself.
                                </p>
                            ) : null}

                            <div className="space-y-2">
                                <p className="text-sm font-medium">It may</p>
                                {request.scopes.map((scope) => (
                                    <div key={scope.name} className="flex items-start gap-2">
                                        <Checkbox
                                            id={`scope-${scope.name}`}
                                            checked={scope.required || granted.includes(scope.name)}
                                            // A required scope is granted whatever is sent; unticking it
                                            // here would only misstate what the Allow click does.
                                            disabled={scope.required}
                                            onCheckedChange={(on) =>
                                                setGranted((prev) =>
                                                    on === true
                                                        ? [...prev, scope.name]
                                                        : prev.filter((name) => name !== scope.name),
                                                )
                                            }
                                        />
                                        <Label htmlFor={`scope-${scope.name}`} className="text-sm font-normal">
                                            {scope.description}
                                        </Label>
                                    </div>
                                ))}
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="oauth-organization">In</Label>
                                <NativeSelect
                                    id="oauth-organization"
                                    value={organizationId}
                                    onChange={(event) => setOrganizationId(event.target.value)}
                                >
                                    {request.organizations.map((org) => (
                                        <NativeSelectOption key={org.id} value={org.id}>
                                            {org.name}
                                        </NativeSelectOption>
                                    ))}
                                </NativeSelect>
                                <p className="text-xs text-muted-foreground">
                                    It acts as you there, with your permissions. Disconnect it any time from your
                                    profile.
                                </p>
                            </div>

                            {error ? <p className="text-sm text-destructive">{error}</p> : null}

                            <div className="flex justify-end gap-2">
                                <Button variant="outline" disabled={sending} onClick={() => decide(false)}>
                                    Deny
                                </Button>
                                <Button
                                    disabled={sending || !organizationId || !granted.length}
                                    onClick={() => decide(true)}
                                >
                                    Allow
                                </Button>
                            </div>
                        </CardContent>
                    </>
                )}
            </Card>
        </div>
    );
}
