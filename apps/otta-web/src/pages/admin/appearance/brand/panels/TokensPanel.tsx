import { Button, CopyButton, FieldError, Textarea } from '@ottabase/ui';
import { Braces } from 'lucide-react';
import { parseTokens, stringifyTokens } from '../tokens';

/** Everything the panels write, as the JSON that is stored. The preview follows it as you type. */
export function TokensPanel({ json, onChange }: { json: string; onChange: (json: string) => void }) {
    const tokens = parseTokens(json);
    const count = tokens ? Object.keys(tokens).length : 0;
    return (
        <div className="flex flex-col gap-3">
            <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                {tokens
                    ? count === 0
                        ? 'This kit says nothing of its own yet.'
                        : `${count} ${count === 1 ? 'part' : 'parts'} set here. Colours are hue, saturation and lightness.`
                    : 'The preview waits at the last version that could be read.'}
            </p>
            <div data-brand-scope="terminal" className="relative overflow-hidden rounded-lg">
                <Textarea
                    aria-label="Design tokens as JSON"
                    aria-invalid={tokens ? undefined : true}
                    rows={16}
                    value={json}
                    spellCheck={false}
                    onChange={(event) => onChange(event.target.value)}
                    className="rounded-lg bg-background pr-11 font-mono text-xs leading-relaxed"
                />
                <CopyButton value={json} label="tokens" className="absolute right-2 top-2" />
            </div>
            {!tokens && (
                <FieldError>
                    This is not valid JSON, so the kit cannot be saved. Look for a missing comma or quote.
                </FieldError>
            )}
            <Button
                variant="ghost"
                size="sm"
                className="self-start"
                disabled={!tokens || json === stringifyTokens(tokens)}
                onClick={() => tokens && onChange(stringifyTokens(tokens))}
            >
                <Braces className="draw-line" />
                Tidy it up
            </Button>
        </div>
    );
}
