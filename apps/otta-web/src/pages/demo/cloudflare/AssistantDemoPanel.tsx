// ============================================================
// The AI demo's Assistant tab: POST /api/ai/assistant
// ============================================================
// The model answers from the app's records through the agent tools (ottabase/packages/mcp.ts),
// read only, as the signed-in person in their current organization. Each tool call it makes
// leaves an `agent:*` audit row, like an MCP client's.
// ============================================================

import { api, isApiError } from '@/lib/api';
import {
    Alert,
    AlertDescription,
    Button,
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupTextarea,
    Skeleton,
    Tag,
} from '@ottabase/ui';
import { ArrowUp, Wrench } from 'lucide-react';
import { useState } from 'react';

interface AssistantResponse {
    text: string;
    /** The tools the model called, in order. */
    tools: string[];
    source: 'byok' | 'platform' | null;
    provider: string | null;
    model: string | null;
}

const QUESTIONS = [
    'How many drafts do I have, and what are they called?',
    'Which posts went out this month?',
    'What can you look up here?',
];
const LONGEST = 4000;

export function AssistantDemoPanel({ signedIn }: { signedIn: boolean }) {
    const [prompt, setPrompt] = useState(QUESTIONS[0]);
    /** What was asked, kept beside its answer while the field moves on. */
    const [asked, setAsked] = useState<string | null>(null);
    const [response, setResponse] = useState<AssistantResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    const ask = async () => {
        const question = prompt.trim();
        if (!signedIn || sending || !question) return;
        setSending(true);
        setAsked(question);
        setError(null);
        setResponse(null);
        try {
            setResponse(
                await api<AssistantResponse>('/api/ai/assistant', { method: 'POST', body: { prompt: question } }),
            );
            // Ready for the next one, unless the person has started it already
            setPrompt((now) => (now.trim() === question ? '' : now));
        } catch (err) {
            setError(isApiError(err) ? err.message : 'The assistant could not answer');
        } finally {
            setSending(false);
        }
    };

    return (
        <section aria-label="Ask about your records" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <h2 className="text-xl font-semibold tracking-[-0.03em]">Ask about your records</h2>
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    The model reads this app with the tools any agent gets, as you, in your current organization. It can
                    look, and change nothing.
                </p>
            </div>

            <div className="overflow-hidden rounded-2xl border">
                <div className="flex min-h-64 flex-col justify-end gap-6 bg-background p-5 sm:p-8" aria-live="polite">
                    {asked ? (
                        <>
                            <p className="ml-auto max-w-[44ch] whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                                {asked}
                            </p>
                            {sending && (
                                <div className="flex max-w-md flex-col gap-2.5" role="status">
                                    <span className="sr-only">Looking it up</span>
                                    <Skeleton className="h-3 w-4/5" />
                                    <Skeleton className="h-3 w-3/5" />
                                </div>
                            )}
                            {error && (
                                <Alert variant="destructive" className="max-w-xl">
                                    <AlertDescription>{error}</AlertDescription>
                                </Alert>
                            )}
                            {response && (
                                <div className="flex max-w-[62ch] flex-col gap-4">
                                    <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed">
                                        {response.text}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
                                        {response.tools.length > 0 ? (
                                            <>
                                                <Wrench className="size-3.5" aria-hidden="true" />
                                                <span>Looked with</span>
                                                {response.tools.map((tool, index) => (
                                                    <Tag key={`${tool}-${index}`} mono>
                                                        {tool}
                                                    </Tag>
                                                ))}
                                            </>
                                        ) : (
                                            <span>It answered without looking anything up.</span>
                                        )}
                                        {response.provider && (
                                            <span>
                                                {response.model} from {response.provider}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <ul className="flex flex-col items-start gap-1">
                            {QUESTIONS.map((question) => (
                                <li key={question}>
                                    <Button
                                        variant="ghost"
                                        className="h-auto whitespace-normal py-2 text-left font-normal leading-snug"
                                        aria-pressed={prompt === question}
                                        onClick={() => setPrompt(question)}
                                    >
                                        {question}
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <form
                    className="border-t bg-card p-3 sm:p-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void ask();
                    }}
                >
                    <InputGroup>
                        <InputGroupTextarea
                            value={prompt}
                            onChange={(event) => setPrompt(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                                event.preventDefault();
                                void ask();
                            }}
                            rows={2}
                            maxLength={LONGEST}
                            aria-label="Question"
                            placeholder="Ask about your posts, your people or your files"
                        />
                        <InputGroupAddon align="block-end" className="justify-between">
                            <span className="text-[0.8125rem] text-muted-foreground">
                                {signedIn ? 'Shift and Enter for a new line' : 'Sign in to ask about your records'}
                            </span>
                            <InputGroupButton
                                type="submit"
                                size="icon-sm"
                                variant="default"
                                aria-label="Ask"
                                disabled={!signedIn || sending || !prompt.trim()}
                            >
                                <ArrowUp />
                            </InputGroupButton>
                        </InputGroupAddon>
                    </InputGroup>
                </form>
            </div>
        </section>
    );
}
