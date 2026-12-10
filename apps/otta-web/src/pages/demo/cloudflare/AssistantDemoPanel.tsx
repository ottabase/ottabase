// ============================================================
// The AI demo's Assistant tab: POST /api/ai/assistant
// ============================================================
// The model answers from the app's records through the agent tools (ottabase/packages/mcp.ts),
// read only, as the signed-in person in their current organization. Each tool call it makes
// leaves an `agent:*` audit row, like an MCP client's.
// ============================================================

import { api, isApiError } from '@/lib/api';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Textarea } from '@ottabase/ui';
import { useState } from 'react';

interface AssistantResponse {
    text: string;
    /** The tools the model called, in order. */
    tools: string[];
    source: 'byok' | 'platform' | null;
    provider: string | null;
    model: string | null;
}

const PROMPT = 'How many drafts do I have, and what are they called?';

export function AssistantDemoPanel({ signedIn }: { signedIn: boolean }) {
    const [prompt, setPrompt] = useState(PROMPT);
    const [response, setResponse] = useState<AssistantResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    const ask = async () => {
        if (!signedIn || !prompt.trim()) return;
        setSending(true);
        setError(null);
        setResponse(null);
        try {
            setResponse(
                await api<AssistantResponse>('/api/ai/assistant', { method: 'POST', body: { prompt: prompt.trim() } }),
            );
        } catch (err) {
            setError(isApiError(err) ? err.message : 'The assistant could not answer');
        } finally {
            setSending(false);
        }
    };

    return (
        <Card className="rounded-xl border-border/70 shadow-none">
            <CardHeader>
                <CardTitle className="text-base">Ask about your records</CardTitle>
                <CardDescription>
                    The model reads this app through the same tools an MCP client gets, as you, in your current
                    organization. It can only read.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <Textarea
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    rows={3}
                    maxLength={4000}
                    aria-label="Question"
                />
                <Button onClick={ask} disabled={!signedIn || sending || !prompt.trim()}>
                    {sending ? 'Looking it up...' : 'Ask'}
                </Button>
                {!signedIn ? <p className="text-sm text-muted-foreground">Sign in to ask about your records.</p> : null}
                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                {response ? (
                    <div className="space-y-3 rounded-lg border p-4">
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">{response.text}</p>
                        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                            {response.tools.length ? (
                                response.tools.map((tool, index) => (
                                    <Badge key={`${tool}-${index}`} variant="outline">
                                        {tool}
                                    </Badge>
                                ))
                            ) : (
                                <span>No tools called</span>
                            )}
                            {response.provider ? (
                                <span>
                                    {response.provider} · {response.model}
                                </span>
                            ) : null}
                        </div>
                    </div>
                ) : null}
            </CardContent>
        </Card>
    );
}
