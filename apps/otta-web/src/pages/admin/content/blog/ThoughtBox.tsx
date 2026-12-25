/**
 * The quickest way to publish: a line or two, set large, with nothing to fill in. The line under it is how much room
 * is left, and it only starts to matter near the end.
 */
import { useApiMutation } from '@ottabase/ottaorm/client';
import { BLURB_MAX_LENGTH } from '@ottabase/ottablog';
import { Button, cn } from '@ottabase/ui';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { whoPublishesNote } from './blogVocabulary';

export interface ThoughtBoxProps {
    canPublish: boolean;
    onSaved: () => void;
    onFailed: (message: string) => void;
    /** Whether something is written, so the page can hand its one primary action to this box. */
    onWritingChange?: (writing: boolean) => void;
}

export function ThoughtBox({ canPublish, onSaved, onFailed, onWritingChange }: ThoughtBoxProps) {
    const [text, setText] = useState('');
    const [sending, setSending] = useState<'draft' | 'published' | null>(null);
    const createThought = useApiMutation<{ id: string }, { text: string; status: 'draft' | 'published' }>({
        endpoint: '/api/blog/blurbs',
        method: 'POST',
        invalidateEntities: ['posts'],
    });
    const over = text.length - BLURB_MAX_LENGTH;
    const ready = text.trim().length > 0 && over <= 0 && !createThought.isPending;

    const change = (next: string) => {
        setText(next);
        onWritingChange?.(next.trim().length > 0);
    };

    const send = async (status: 'draft' | 'published') => {
        if (!ready) return;
        setSending(status);
        try {
            await createThought.mutateAsync({ text: text.trim(), status });
            change('');
            onSaved();
        } catch (error) {
            onFailed(error instanceof Error ? error.message : 'Your words are still here. Try again in a moment.');
        } finally {
            setSending(null);
        }
    };

    return (
        <section aria-label="Share a thought" className="flex flex-col">
            <textarea
                value={text}
                onChange={(event) => change(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
                    event.preventDefault();
                    void send(canPublish ? 'published' : 'draft');
                }}
                aria-label="Your thought"
                aria-invalid={over > 0 || undefined}
                placeholder="Share a thought"
                rows={2}
                className="block min-h-[4.75rem] w-full resize-none border-0 bg-transparent p-0 font-heading text-2xl font-medium leading-[1.3] tracking-[-0.03em] outline-hidden [field-sizing:content] placeholder:text-faint-foreground focus:outline-hidden sm:text-[1.75rem]"
            />
            <div aria-hidden="true" className="mt-4 h-0.5 overflow-hidden rounded-full bg-secondary">
                <div
                    className={cn(
                        'h-full origin-left rounded-full transition duration-normal ease-theme',
                        over > 0 ? 'bg-warning' : 'bg-primary',
                    )}
                    style={{ transform: `scaleX(${Math.min(1, text.length / BLURB_MAX_LENGTH)})` }}
                />
            </div>
            <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2">
                <p
                    className={cn(
                        'mr-auto max-w-[44ch] text-pretty text-sm',
                        over > 0 ? 'text-warning-text' : 'text-muted-foreground',
                    )}
                >
                    {over > 0
                        ? `${over.toLocaleString()} over. Trim it, or make it an article.`
                        : text.length > BLURB_MAX_LENGTH * 0.8
                          ? `${(BLURB_MAX_LENGTH - text.length).toLocaleString()} characters left`
                          : canPublish
                            ? 'No title needed. It goes straight into the timeline.'
                            : whoPublishesNote()}
                </p>
                <div className="ml-auto flex items-center gap-2">
                    <Button
                        variant={canPublish ? 'ghost' : 'outline'}
                        onClick={() => void send('draft')}
                        disabled={!ready}
                        loading={sending === 'draft'}
                    >
                        Save draft
                    </Button>
                    {canPublish && (
                        <Button
                            variant={ready || sending ? 'default' : 'outline'}
                            onClick={() => void send('published')}
                            disabled={!ready}
                            loading={sending === 'published'}
                            title="Ctrl+Enter"
                        >
                            <Send className="draw-line" />
                            Publish
                        </Button>
                    )}
                </div>
            </div>
        </section>
    );
}
