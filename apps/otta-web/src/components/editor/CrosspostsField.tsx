import { MAX_CROSSPOSTS, type PostCrosspost } from '@ottabase/ottablog';
import { Button, Input, Label, RadioGroup, RadioGroupItem } from '@ottabase/ui';
import { Plus, X } from 'lucide-react';
import { useId } from 'react';

/**
 * Drop the blank rows the editor leaves behind, and add the scheme people omit when they paste
 * from a share sheet. The server still validates the result; this only removes the two ways an
 * otherwise fine link would come back as an error.
 */
export function cleanCrossposts(items: PostCrosspost[]): PostCrosspost[] {
    return items
        .map((item) => {
            const url = item.url.trim();
            return { ...item, url: !url || /^https?:\/\//i.test(url) ? url : `https://${url}` };
        })
        .filter((item) => item.url);
}

/** Stable comparison for dirty-tracking: the list is small and ordered, so JSON is the exact check. */
export function crosspostsKey(items: PostCrosspost[] | null | undefined): string {
    return JSON.stringify(cleanCrossposts(items ?? []));
}

/** The answer for a closed details row. */
export function crosspostsAnswer(items: PostCrosspost[]): string {
    const links = cleanCrossposts(items);
    if (links.length === 0) return 'Only here';
    const hosts = links.map((link) => {
        try {
            return new URL(link.url).hostname.replace(/^www\./, '');
        } catch {
            return link.url;
        }
    });
    return hosts.join(', ');
}

export interface CrosspostsFieldProps {
    value: PostCrosspost[];
    onChange: (next: PostCrosspost[]) => void;
    /** What this post is, for the description copy — "thought", "article", "journal". */
    noun?: string;
}

/**
 * Where else this post lives.
 *
 * One field for every content type, because the answer is the same shape whether the post is a
 * thought, an article, or a photo journal: a short list of permalinks, at most one of which is
 * where it actually started. "Where it started" is one radio group over the post and its links, so
 * "at most one" needs no rule of its own and "here" is a choice, not the absence of one.
 */
export function CrosspostsField({ value, onChange, noun = 'post' }: CrosspostsFieldProps) {
    const id = useId();
    const origin = value.findIndex((link) => link.origin);

    return (
        <div className="flex flex-col gap-4">
            <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                Link the same {noun} on Instagram, X or anywhere else.
            </p>
            {value.length > 0 && (
                <RadioGroup
                    aria-label="Where it started"
                    value={origin === -1 ? 'here' : String(origin)}
                    onValueChange={(next) =>
                        onChange(
                            value.map((item, i) =>
                                String(i) === next ? { ...item, origin: true } : { url: item.url },
                            ),
                        )
                    }
                    className="flex flex-col gap-4"
                >
                    {value.map((link, index) => (
                        // Rows are positional and the URL is the field being typed, so the index is the
                        // only stable identity available here.
                        <div key={index} className="flex flex-col gap-2">
                            <div className="flex items-center gap-1">
                                <Input
                                    type="url"
                                    inputMode="url"
                                    value={link.url}
                                    onChange={(event) =>
                                        onChange(
                                            value.map((item, i) =>
                                                i === index ? { ...item, url: event.target.value } : item,
                                            ),
                                        )
                                    }
                                    onBlur={() => onChange(cleanCrossposts(value))}
                                    placeholder="https://instagram.com/p/..."
                                    aria-label={`Link ${index + 1}`}
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Remove link ${index + 1}`}
                                    onClick={() => onChange(value.filter((_, i) => i !== index))}
                                >
                                    <X />
                                </Button>
                            </div>
                            <Label className="flex w-fit items-center gap-2 text-[0.8125rem] font-normal text-subtle-foreground">
                                <RadioGroupItem value={String(index)} id={`${id}-${index}`} />
                                It started there
                            </Label>
                        </div>
                    ))}
                    {origin !== -1 && (
                        <Label className="flex w-fit items-center gap-2 text-[0.8125rem] font-normal text-subtle-foreground">
                            <RadioGroupItem value="here" id={`${id}-here`} />
                            It started here
                        </Label>
                    )}
                </RadioGroup>
            )}
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={value.length >= MAX_CROSSPOSTS}
                onClick={() => onChange([...value, { url: '' }])}
            >
                <Plus className="draw-line" />
                Add link
            </Button>
        </div>
    );
}
