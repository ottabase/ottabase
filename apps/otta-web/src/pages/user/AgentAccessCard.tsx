// ============================================================
// Agent access on the profile: connect an AI agent (Claude Code, Cursor, a script) to this app
// ============================================================
// The agent calls the app's MCP server (`/api/mcp`, ottabase/packages/mcp.ts) with a personal
// key and acts as this person, inside the organization they are in when they create the key:
// their permissions there, nothing more. The key is shown once; the list revokes it.
// ============================================================

import { isApiError } from '@/lib/api';
import { APP_ID } from '@/ottabase/config';
// Types only: the root entry also carries the Worker side.
import type { ApiKeyView, IssuedKey } from '@ottabase/apikeys';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, CopyButton } from '@ottabase/ui';
import { Bot } from 'lucide-react';
import { useState } from 'react';

const KEYS_QUERY = ['profile', 'agent-keys'];
/** The name of a key made here. */
const AGENT_KEY_NAME = 'Agent (read only)';
const DAY = 86_400_000;
const AGENT_KEY_DAYS = 90;

function Snippet({ label, value }: { label: string; value: string }) {
    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{label}</span>
                <CopyButton value={value} label={label} notify />
            </div>
            <pre className="overflow-x-auto rounded-md bg-muted px-3 py-2 text-xs leading-relaxed">{value}</pre>
        </div>
    );
}

export function AgentAccessCard() {
    const serverUrl = `${window.location.origin}/api/mcp`;
    const [issued, setIssued] = useState<string | null>(null);

    const keys = useApiQuery<{ data: ApiKeyView[] }>({ queryKey: KEYS_QUERY, endpoint: '/api/keys' });
    const create = useApiMutation<{ data: IssuedKey }, { name: string; scopes: string[]; expiresAt: number }>({
        endpoint: '/api/keys',
        invalidateKeys: [KEYS_QUERY],
        mutationOptions: { onSuccess: (response) => setIssued(response.data.key) },
    });
    const revoke = useApiMutation<unknown, string>({
        endpoint: (id) => `/api/keys/${id}`,
        method: 'DELETE',
        invalidateKeys: [KEYS_QUERY],
    });

    // By scope, not name: a key an agent can use is listed (and revocable) however it was made.
    const agentKeys = (keys.data?.data ?? []).filter(
        (key) => !key.revokedAt && key.scopes.some((scope) => scope.startsWith('agent:')),
    );
    const bearer = issued ?? 'ok_live_...';
    const claudeCode = `claude mcp add --transport http ${APP_ID} ${serverUrl} --header "Authorization: Bearer ${bearer}"`;
    const cursor = JSON.stringify(
        { mcpServers: { [APP_ID]: { url: serverUrl, headers: { Authorization: `Bearer ${bearer}` } } } },
        null,
        2,
    );

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Bot className="size-4" aria-hidden />
                    Agent access
                </CardTitle>
                <CardDescription>
                    Let an AI agent read this app&apos;s records as you, in your current organization. It sees what you
                    can see there, and it cannot change anything with a read-only key.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
                <Snippet label="MCP server URL" value={serverUrl} />

                {issued ? (
                    <div className="space-y-4 rounded-md border p-4">
                        <p className="text-sm">
                            Your key is below. Copy it now: it is not shown again. It expires in {AGENT_KEY_DAYS} days.
                        </p>
                        <Snippet label="Key" value={issued} />
                        <Snippet label="Claude Code" value={claudeCode} />
                        <Snippet label="Cursor (.cursor/mcp.json)" value={cursor} />
                        <Button variant="outline" size="sm" onClick={() => setIssued(null)}>
                            Done
                        </Button>
                    </div>
                ) : (
                    <div className="space-y-2">
                        <Button
                            size="sm"
                            disabled={create.isPending}
                            onClick={() =>
                                create.mutate({
                                    name: AGENT_KEY_NAME,
                                    // The agent scopes are namespaced: a key with the app's own
                                    // 'read'/'write' scopes is not an agent key.
                                    scopes: ['agent:read'],
                                    expiresAt: Date.now() + AGENT_KEY_DAYS * DAY,
                                })
                            }
                        >
                            {create.isPending ? 'Creating...' : 'Create a key for an agent'}
                        </Button>
                        {create.error ? (
                            <p className="text-sm text-destructive">
                                {isApiError(create.error) ? create.error.message : 'The key could not be created'}
                            </p>
                        ) : null}
                    </div>
                )}

                {agentKeys.length ? (
                    <div className="space-y-2">
                        <p className="text-sm font-medium">Agent keys</p>
                        <ul className="divide-y rounded-md border">
                            {agentKeys.map((key) => (
                                <li key={key.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                                    <div className="min-w-0">
                                        <p className="truncate font-medium">{key.name}</p>
                                        <p className="font-mono text-xs text-muted-foreground">{key.prefix}...</p>
                                    </div>
                                    <span className="text-muted-foreground">
                                        {key.scopes.includes('agent:write') ? 'Read and write' : 'Read only'} ·{' '}
                                        {key.lastUsedAt
                                            ? `Used ${new Date(key.lastUsedAt).toLocaleDateString()}`
                                            : 'Never used'}
                                    </span>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        disabled={revoke.isPending}
                                        onClick={() => revoke.mutate(key.id)}
                                    >
                                        Revoke
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}
            </CardContent>
        </Card>
    );
}
