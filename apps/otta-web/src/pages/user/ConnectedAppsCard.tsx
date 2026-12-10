// ============================================================
// Connected apps on the profile: the MCP clients this person allowed through OAuth
// ============================================================
// Each one (Claude, ChatGPT, Cursor) holds tokens that act as this person in the organization
// they picked when they agreed. Disconnecting revokes every token of that app for them at once.
// ============================================================

import { isApiError } from '@/lib/api';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
// Types only: the root entry also carries the Worker side.
import type { OAuthConnection } from '@ottabase/oauth-server';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ottabase/ui';
import { Plug } from 'lucide-react';

const CONNECTIONS_QUERY = ['profile', 'oauth-connections'];

export function ConnectedAppsCard() {
    const connections = useApiQuery<{ data: OAuthConnection[] }>({
        queryKey: CONNECTIONS_QUERY,
        endpoint: '/api/oauth/connections',
    });
    const disconnect = useApiMutation<unknown, string>({
        endpoint: (clientId) => `/api/oauth/connections/${encodeURIComponent(clientId)}`,
        method: 'DELETE',
        invalidateKeys: [CONNECTIONS_QUERY],
    });
    const list = connections.data?.data ?? [];

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Plug className="size-4" aria-hidden />
                    Connected apps
                </CardTitle>
                <CardDescription>
                    AI apps you connected with &quot;Connect&quot; (Claude, ChatGPT, Cursor). Each acts as you in the
                    organization you chose.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {list.length ? (
                    <ul className="divide-y rounded-md border">
                        {list.map((app) => (
                            <li
                                key={app.clientId}
                                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                            >
                                <div className="min-w-0">
                                    <p className="truncate font-medium">{app.clientName}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {app.scopes.join(', ')} · since {new Date(app.connectedAt).toLocaleDateString()}
                                    </p>
                                </div>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={disconnect.isPending}
                                    onClick={() => disconnect.mutate(app.clientId)}
                                >
                                    Disconnect
                                </Button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        {connections.error && isApiError(connections.error)
                            ? connections.error.message
                            : 'No apps connected.'}
                    </p>
                )}
            </CardContent>
        </Card>
    );
}
