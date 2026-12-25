/**
 * /sessions: every device signed in to this account, as a list of things you recognise. This one first, then the others,
 * newest first: a name you can give it, the device, where it is, since when, and one press to sign it out (or all of the
 * others). Ids are opaque server HMACs; the server only ever touches the caller's own sessions.
 */
import { InlineName } from '@/components/InlineName';
import { RelativeTime } from '@/components/RelativeTime';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { SettingsPage } from '@/components/SettingsPage';
import { useSession } from '@/lib/auth';
import type { SessionSummary } from '@ottabase/auth/backend';
import { useEndpointMutation, useEndpointQuery } from '@ottabase/ottaorm/client';
import { listSessions, renameSession, revokeOtherSessions, revokeSession } from '../../../ottabase/endpoints/sessions';
import { Button, ConfirmDialog, LiveDot, Skeleton, cn, toast } from '@ottabase/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Laptop, LogOut, MonitorSmartphone, Smartphone, Tablet, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

const SESSIONS_KEY = ['me', 'sessions'];

/** "Expires in 3 days" from a future epoch; never shows "expired" since the TTL removes those rows. */
export function expiresIn(expiresAt: number, now = Date.now()): string {
    const ms = expiresAt - now;
    if (ms <= 0) return 'Expires soon';
    const minutes = Math.round(ms / 60_000);
    if (minutes < 60) return `Expires in ${minutes} min`;
    const hours = Math.round(ms / 3_600_000);
    if (hours < 48) return `Expires in ${hours} hour${hours === 1 ? '' : 's'}`;
    const days = Math.round(ms / 86_400_000);
    return `Expires in ${days} day${days === 1 ? '' : 's'}`;
}

/** The shape of the thing, from what the browser said about itself. */
function deviceIcon(device: string | null): LucideIcon {
    if (!device) return MonitorSmartphone;
    if (/ipad|tablet/i.test(device)) return Tablet;
    if (/iphone|android|mobile|phone/i.test(device)) return Smartphone;
    return Laptop;
}

export function SessionsPage() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { logout } = useSession();
    const [confirm, setConfirm] = useState<{ kind: 'signout' | 'revoke' | 'others'; id?: string } | null>(null);

    // Typed by the shared declarations in ottabase/endpoints/sessions.ts, which the Worker serves.
    const sessions = useEndpointQuery(
        listSessions,
        {},
        {
            queryKey: SESSIONS_KEY,
            select: (r) => r.sessions,
            queryOptions: { meta: { errorPresentation: 'inline' } },
        },
    );
    const invalidate = () => queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });

    const rename = useEndpointMutation(renameSession, {
        mutationOptions: {
            onSuccess: () => invalidate(),
            onError: (error) => toast.error('The name was not saved', { description: error.message }),
        },
    });

    const revoke = useEndpointMutation(revokeSession, {
        mutationOptions: {
            onSuccess: (result) => {
                if (result.signedOut) {
                    logout();
                    void navigate({ to: '/' });
                    return;
                }
                toast.success('Signed out there');
                invalidate();
            },
            onError: (error) => toast.error('It is still signed in', { description: error.message }),
        },
    });

    const revokeOthers = useEndpointMutation(revokeOtherSessions, {
        mutationOptions: {
            onSuccess: ({ revoked }) => {
                toast.success(
                    revoked === 0
                        ? 'You were not signed in anywhere else'
                        : `Signed out of ${revoked} other ${revoked === 1 ? 'place' : 'places'}`,
                );
                invalidate();
            },
            onError: (error) => toast.error('The others are still signed in', { description: error.message }),
        },
    });

    const { here, others } = useMemo(() => {
        const list = sessions.data ?? [];
        return { here: list.find((entry) => entry.current), others: list.filter((entry) => !entry.current) };
    }, [sessions.data]);

    const row = (session: SessionSummary) => {
        const Icon = deviceIcon(session.device);
        const device = session.device ?? 'A browser we do not know';
        const ending = revoke.isPending && revoke.variables?.params.id === session.id;
        return (
            <li
                key={session.id}
                className={cn(
                    'flex items-start gap-3 py-5 transition-opacity duration-normal ease-theme',
                    (ending || (!session.current && revokeOthers.isPending)) && 'opacity-50',
                )}
            >
                <span
                    aria-hidden="true"
                    className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground',
                        session.current && 'border-accent-line bg-accent text-accent-foreground',
                    )}
                >
                    <Icon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-x-8 gap-y-1 pl-2 md:flex-row md:justify-between">
                    <div className="flex min-w-0 flex-col items-start">
                        <InlineName
                            value={session.name}
                            placeholder={device}
                            label="Name of this device"
                            onSave={(name) => rename.mutateAsync({ params: { id: session.id }, input: { name } })}
                            disabled={rename.isPending}
                            pending={rename.isPending && rename.variables?.params.id === session.id}
                            className="text-[0.9375rem] font-semibold"
                        />
                        <span className="max-w-full break-words text-sm text-muted-foreground md:truncate">
                            {/* A named device still says what it is */}
                            {[session.name && device, session.geo].filter(Boolean).join(', ') || 'Place not known'}
                            {session.ip && <span className="ml-2 font-mono text-[0.8125rem]">{session.ip}</span>}
                        </span>
                    </div>
                    <div className="flex shrink-0 flex-col text-sm md:items-end md:pt-1 md:text-right">
                        {session.current ? (
                            <span className="inline-flex items-center gap-2 font-medium text-success-text">
                                <LiveDot />
                                This device
                            </span>
                        ) : (
                            <span>
                                Signed in <RelativeTime value={session.createdAt} />
                            </span>
                        )}
                        <span className="text-muted-foreground">{expiresIn(session.expiresAt)}</span>
                    </div>
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    className="mt-1 shrink-0"
                    loading={ending}
                    disabled={revoke.isPending}
                    onClick={() => setConfirm({ kind: session.current ? 'signout' : 'revoke', id: session.id })}
                >
                    Sign out
                </Button>
            </li>
        );
    };

    const count = others.length;
    return (
        <SettingsPage
            title="Sessions"
            description={
                !here
                    ? 'Where you are signed in.'
                    : count === 0
                      ? 'You are signed in here, and nowhere else.'
                      : `You are signed in here and in ${count} other ${count === 1 ? 'place' : 'places'}. Sign out of any you do not recognise.`
            }
        >
            {sessions.isPending ? (
                <div className="flex flex-col divide-y border-y" aria-busy="true" aria-label="Loading">
                    {[0, 1, 2].map((index) => (
                        <div key={index} className="flex items-center gap-6 py-5">
                            <Skeleton className="size-11 shrink-0 rounded-lg" />
                            <div className="flex flex-1 flex-col gap-2.5">
                                <Skeleton className="h-4 w-40" />
                                <Skeleton className="h-4 w-56" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : sessions.isError ? (
                <ApiErrorDisplay what="Your sessions" error={sessions.error} onRetry={() => void sessions.refetch()} />
            ) : (
                <>
                    {here && <ul className="border-y">{row(here)}</ul>}
                    {count > 0 && (
                        <section aria-labelledby="other-sessions" className="flex flex-col gap-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <h2 id="other-sessions" className="text-lg font-semibold tracking-[-0.025em]">
                                    Everywhere else
                                </h2>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    loading={revokeOthers.isPending}
                                    onClick={() => setConfirm({ kind: 'others' })}
                                >
                                    <LogOut className="draw-line" />
                                    {count === 1 ? 'Sign it out' : `Sign out all ${count}`}
                                </Button>
                            </div>
                            <ul className="divide-y border-y">{others.map(row)}</ul>
                        </section>
                    )}
                </>
            )}

            <ConfirmDialog
                open={confirm !== null}
                onOpenChange={(open) => !open && setConfirm(null)}
                tone="destructive"
                title={
                    confirm?.kind === 'signout'
                        ? 'Sign out here?'
                        : confirm?.kind === 'others'
                          ? 'Sign out everywhere else?'
                          : 'Sign out there?'
                }
                description={
                    confirm?.kind === 'signout'
                        ? 'You go back to the home page. Your other devices stay signed in.'
                        : confirm?.kind === 'others'
                          ? `${count} ${count === 1 ? 'device has' : 'devices have'} to sign in again. This one stays signed in.`
                          : 'That device has to sign in again. If you do not know it, change your password too.'
                }
                confirmLabel={confirm?.kind === 'others' && count > 1 ? `Sign out ${count} devices` : 'Sign out'}
                onConfirm={() => {
                    const action = confirm;
                    setConfirm(null);
                    if (!action) return;
                    if (action.kind === 'others') revokeOthers.mutate({});
                    else if (action.id) revoke.mutate({ params: { id: action.id } });
                }}
            />
        </SettingsPage>
    );
}
