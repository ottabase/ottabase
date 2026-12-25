// ============================================================
// Agent access on the profile: connect an AI agent (Claude Code, Cursor, a script) to this app
// ============================================================
// The agent calls the app's MCP server (`/api/mcp`, ottabase/packages/mcp.ts) with a personal
// key and acts as this person, inside the organization they are in when they create the key:
// their permissions there, nothing more. The key is shown once; the list revokes it.
// ============================================================

import { RelativeTime } from '@/components/RelativeTime';
import { isApiError } from '@/lib/api';
import { APP_ID } from '@/ottabase/config';
// Types only: the root entry also carries the Worker side.
import type { ApiKeyView, IssuedKey } from '@ottabase/apikeys';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    ConfirmDialog,
    CopyButton,
    PageSection,
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
    Tag,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Bot, KeyRound } from 'lucide-react';
import { useState } from 'react';

const KEYS_QUERY = ['profile', 'agent-keys'];
/** The name of a key made here. */
const AGENT_KEY_NAME = 'Agent (read only)';
const DAY = 86_400_000;
const AGENT_KEY_DAYS = 90;

export function AgentAccessCard() {
    const serverUrl = `${window.location.origin}/api/mcp`;
    const [issued, setIssued] = useState<string | null>(null);
    const [revoking, setRevoking] = useState<ApiKeyView | null>(null);

    const keys = useApiQuery<{ data: ApiKeyView[] }>({
        queryKey: KEYS_QUERY,
        endpoint: '/api/keys',
        queryOptions: { meta: { errorPresentation: 'local' } },
    });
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
    const claudeCode = `claude mcp add --transport http ${APP_ID} ${serverUrl} --header "Authorization: Bearer ${issued}"`;
    const cursor = JSON.stringify(
        { mcpServers: { [APP_ID]: { url: serverUrl, headers: { Authorization: `Bearer ${issued}` } } } },
        null,
        2,
    );

    return (
        <PageSection
            split
            title="Agent access"
            description="Let an AI agent read the app's records as you, in the organization you are in now. A read-only key changes nothing."
        >
            <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Server address</span>
                    <span className="inline-flex w-fit max-w-full items-center gap-0.5 rounded-md border bg-background pl-2.5 font-mono text-[0.8125rem]">
                        <span className="truncate">{serverUrl}</span>
                        <CopyButton value={serverUrl} label="server address" className="size-8" />
                    </span>
                </div>

                {issued ? (
                    <div className="flex flex-col gap-4">
                        <Alert variant="warning">
                            <KeyRound />
                            <AlertTitle>Copy it now</AlertTitle>
                            <AlertDescription>
                                The key is not shown again. It stops working in {AGENT_KEY_DAYS} days.
                            </AlertDescription>
                        </Alert>
                        <Tabs defaultValue="claude">
                            <TabsList variant="segmented">
                                <TabsTrigger value="claude">Claude Code</TabsTrigger>
                                <TabsTrigger value="cursor">Cursor</TabsTrigger>
                                <TabsTrigger value="key">Only the key</TabsTrigger>
                            </TabsList>
                            <TabsContent value="claude">
                                <CodeBlock code={claudeCode} language="bash" />
                            </TabsContent>
                            <TabsContent value="cursor">
                                <CodeBlock code={cursor} language="json" filename=".cursor/mcp.json" />
                            </TabsContent>
                            <TabsContent value="key">
                                <CodeBlock code={issued} language="text" />
                            </TabsContent>
                        </Tabs>
                        <Button variant="outline" className="w-fit" onClick={() => setIssued(null)}>
                            I have copied it
                        </Button>
                    </div>
                ) : (
                    <div className="flex flex-col gap-2">
                        <Button
                            variant="outline"
                            className="w-fit"
                            loading={create.isPending}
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
                            <Bot className="draw-line" />
                            Create a key for an agent
                        </Button>
                        {create.error && (
                            <p role="alert" className="text-sm text-destructive-text">
                                {isApiError(create.error) ? create.error.message : 'The key was not made. Try again.'}
                            </p>
                        )}
                    </div>
                )}

                {keys.error && (
                    <p role="alert" className="text-sm text-destructive-text">
                        Your agent keys did not load, so there may be some that are not shown. Reload the page to see
                        them.
                    </p>
                )}

                {agentKeys.length > 0 && (
                    <ul aria-label="Agent keys" className="-mb-3 divide-y border-t">
                        {agentKeys.map((key) => (
                            <li key={key.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                                <div className="flex min-w-0 flex-col gap-1">
                                    <p className="flex flex-wrap items-center gap-2 font-medium">
                                        <span className="truncate">{key.name}</span>
                                        <Tag mono>{key.prefix}…</Tag>
                                    </p>
                                    <p className="text-muted-foreground">
                                        {key.scopes.includes('agent:write') ? 'Reads and writes' : 'Reads only'},{' '}
                                        {key.lastUsedAt ? (
                                            <>
                                                used <RelativeTime value={key.lastUsedAt} />
                                            </>
                                        ) : (
                                            'not used yet'
                                        )}
                                    </p>
                                </div>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    loading={revoke.isPending && revoke.variables === key.id}
                                    disabled={revoke.isPending}
                                    onClick={() => setRevoking(key)}
                                >
                                    Revoke
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <ConfirmDialog
                open={revoking !== null}
                onOpenChange={(open) => !open && setRevoking(null)}
                tone="destructive"
                title={`Revoke ${revoking?.name ?? 'this key'}?`}
                description="Whatever uses it stops at once, and it cannot be turned on again."
                confirmLabel="Revoke key"
                onConfirm={() => {
                    if (revoking) revoke.mutate(revoking.id);
                    setRevoking(null);
                }}
            />
        </PageSection>
    );
}
