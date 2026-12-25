// ============================================================
// Connected apps on the profile: the MCP clients this person allowed through OAuth
// ============================================================
// Each one (Claude, ChatGPT, Cursor) holds tokens that act as this person in the organization
// they picked when they agreed. Disconnecting revokes every token of that app for them at once.
// ============================================================

import { RelativeTime } from '@/components/RelativeTime';
import { isApiError } from '@/lib/api';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
// Types only: the root entry also carries the Worker side.
import type { OAuthConnection } from '@ottabase/oauth-server';
import { Button, ConfirmDialog, PageSection, Skeleton } from '@ottabase/ui';
import { useState } from 'react';

const CONNECTIONS_QUERY = ['profile', 'oauth-connections'];

/** "Reads" or "Reads and writes": what the granted scopes let it do. */
const whatItDoes = (scopes: string[]) => (scopes.includes('write') ? 'Reads and writes as you' : 'Reads as you');

export function ConnectedAppsCard() {
    const [leaving, setLeaving] = useState<OAuthConnection | null>(null);
    const connections = useApiQuery<{ data: OAuthConnection[] }>({
        queryKey: CONNECTIONS_QUERY,
        endpoint: '/api/oauth/connections',
        queryOptions: { meta: { errorPresentation: 'local' } },
    });
    const disconnect = useApiMutation<unknown, string>({
        endpoint: (clientId) => `/api/oauth/connections/${encodeURIComponent(clientId)}`,
        method: 'DELETE',
        invalidateKeys: [CONNECTIONS_QUERY],
    });
    const list = connections.data?.data ?? [];

    return (
        <PageSection
            split
            title="Connected apps"
            description="Claude, ChatGPT, Cursor and others you pressed Connect in. Each acts as you, in the organization you chose."
        >
            {connections.isLoading ? (
                <Skeleton className="h-12" aria-label="Loading connected apps" />
            ) : list.length > 0 ? (
                <ul className="-my-3 divide-y">
                    {list.map((app) => (
                        <li key={app.clientId} className="flex items-center justify-between gap-4 py-3 text-sm">
                            <div className="min-w-0">
                                <p className="truncate font-medium">{app.clientName}</p>
                                <p className="text-muted-foreground">
                                    {whatItDoes(app.scopes)}, connected <RelativeTime value={app.connectedAt} />
                                </p>
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                loading={disconnect.isPending && disconnect.variables === app.clientId}
                                disabled={disconnect.isPending}
                                onClick={() => setLeaving(app)}
                            >
                                Disconnect
                            </Button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-sm text-muted-foreground">
                    {connections.error
                        ? isApiError(connections.error)
                            ? connections.error.message
                            : 'The list did not load. Reload the page to try again.'
                        : 'None yet. Start from the app: add this one there, and it sends you here to agree.'}
                </p>
            )}

            <ConfirmDialog
                open={leaving !== null}
                onOpenChange={(open) => !open && setLeaving(null)}
                tone="destructive"
                title={`Disconnect ${leaving?.clientName ?? 'this app'}?`}
                description="It loses access at once. To use it again you connect it again from the app."
                confirmLabel="Disconnect"
                onConfirm={() => {
                    if (leaving) disconnect.mutate(leaving.clientId);
                    setLeaving(null);
                }}
            />
        </PageSection>
    );
}
