import { api, isApiError } from '@/lib/api';
import type { ShortlinkRecord } from '@ottabase/shortlinks';
import { Button, cn, CopyButton, FieldError, InputGroup, InputGroupAddon, InputGroupInput } from '@ottabase/ui';
import { Check, ChevronDown, Link2, SlidersHorizontal } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { draftErrors, EMPTY_DRAFT, randomCode, toPayload, withoutScheme, type LinkDraft } from '../links';
import { ShortlinkFields } from './ShortlinkForm';

/** A line of this many characters fills the measure. */
const FULL = 160;
const ruler = (length: number) => `${Math.min(100, (length / FULL) * 100)}%`;

/** Two endings in 2.2 billion meet about never, but a taken one is not the person's problem to solve. */
async function create(draft: LinkDraft): Promise<ShortlinkRecord> {
    const madeUp = !draft.shortCode.trim();
    for (let attempt = 1; ; attempt++) {
        try {
            const body = toPayload(madeUp ? { ...draft, shortCode: randomCode() } : draft);
            return (await api<{ data: ShortlinkRecord }>('/api/shortlinks', { method: 'POST', body })).data;
        } catch (error) {
            const taken = isApiError(error) && error.code === 'DUPLICATE_SHORT_CODE';
            if (!(madeUp && taken && attempt < 3)) throw error;
        }
    }
}

/**
 * One field: paste a long address, get a short one. The line under it is as long as the address is, so what this does
 * can be seen.
 */
export function ShortlinkMaker({
    base,
    made,
    onMade,
    onClear,
}: {
    base: string;
    /** The short address just made, once it exists. */
    made: { url: string; from: string } | null;
    onMade: (link: ShortlinkRecord) => void | Promise<void>;
    onClear: () => void;
}) {
    const field = useRef<HTMLInputElement>(null);
    const [draft, setDraft] = useState(EMPTY_DRAFT);
    const [more, setMore] = useState(false);
    const [saving, setSaving] = useState(false);
    const [tried, setTried] = useState(false);
    const [refused, setRefused] = useState<{ code?: string; message: string } | null>(null);

    const errors = draftErrors(draft, { endingRequired: false });
    const taken =
        refused?.code === 'DUPLICATE_SHORT_CODE' ? 'Another link has that ending. Try a different one.' : null;
    const problem = (tried && errors.fullUrl) || (refused && !taken ? refused.message : null);

    const change = (next: Partial<LinkDraft>) => {
        setDraft((previous) => ({ ...previous, ...next }));
        setRefused(null);
        setTried(false);
    };

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setTried(true);
        if (errors.fullUrl || errors.shortCode) {
            if (errors.fullUrl) field.current?.focus();
            return;
        }
        setSaving(true);
        setRefused(null);
        try {
            const link = await create(draft);
            setDraft(EMPTY_DRAFT);
            setMore(false);
            setTried(false);
            await onMade(link);
        } catch (error) {
            setRefused(isApiError(error) ? error : { message: 'The link was not made. Try again in a moment.' });
        } finally {
            setSaving(false);
        }
    };

    const long = draft.fullUrl.trim().length;
    const saved = made ? made.from.length - made.url.length : 0;

    return (
        <section aria-label="Make a shortlink" className="flex flex-col gap-3">
            {made ? (
                <div
                    role="status"
                    className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary bg-card py-2 pl-4 pr-2"
                >
                    <Check aria-hidden="true" className="draw-in size-5 shrink-0 text-primary" />
                    <a
                        href={made.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link-line min-w-0 truncate font-mono text-base font-medium"
                    >
                        {withoutScheme(made.url)}
                    </a>
                    <CopyButton
                        autoFocus
                        value={made.url}
                        label="shortlink"
                        variant="default"
                        size="default"
                        className="ml-auto [&_svg]:text-current!"
                    >
                        Copy link
                    </CopyButton>
                </div>
            ) : (
                <form id="make-shortlink" onSubmit={submit} noValidate>
                    <InputGroup className="h-14 rounded-xl bg-card">
                        <InputGroupAddon className="pl-4">
                            <Link2 />
                        </InputGroupAddon>
                        <InputGroupInput
                            ref={field}
                            aria-label="Address to shorten"
                            placeholder="Paste a long address"
                            className="text-base"
                            inputMode="url"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={draft.fullUrl}
                            onChange={(event) => change({ fullUrl: event.target.value })}
                            disabled={saving}
                            aria-invalid={!!problem || undefined}
                            aria-describedby="make-shortlink-help"
                        />
                        <InputGroupAddon align="inline-end" className="pr-4">
                            <Button type="submit" loading={saving}>
                                Shorten
                            </Button>
                        </InputGroupAddon>
                    </InputGroup>
                </form>
            )}

            <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
                <span aria-hidden="true" className="relative h-px min-w-24 flex-1 bg-border">
                    <span
                        className={cn(
                            'absolute -top-px left-0 h-0.5 rounded-full bg-primary transition-[width] duration-slow ease-theme',
                        )}
                        style={{ width: ruler(made ? made.url.length : long) }}
                    />
                </span>
                {made ? (
                    <>
                        <span className="text-sm tabular-nums text-muted-foreground">
                            {saved > 0 ? `${made.from.length} characters are now ${made.url.length}` : 'Ready to share'}
                        </span>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="max-sm:-ml-3 sm:-mr-3"
                            onClick={() => {
                                onClear();
                                requestAnimationFrame(() => field.current?.focus());
                            }}
                        >
                            Shorten another
                        </Button>
                    </>
                ) : (
                    <>
                        {long > 0 && (
                            <span className="text-sm tabular-nums text-subtle-foreground">
                                {long} {long === 1 ? 'character' : 'characters'}
                            </span>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="max-sm:-ml-3 sm:-mr-3"
                            aria-expanded={more}
                            aria-controls="make-shortlink-more"
                            onClick={() => setMore(!more)}
                        >
                            <SlidersHorizontal className="draw-line" />
                            Choose the ending and more
                            <ChevronDown
                                className={cn('transition-transform duration-fast ease-theme', more && 'rotate-180')}
                            />
                        </Button>
                    </>
                )}
            </div>
            <div id="make-shortlink-help">{problem && <FieldError>{problem}</FieldError>}</div>

            {more && !made && (
                <div id="make-shortlink-more" className="border-b pb-8 pt-1">
                    <ShortlinkFields
                        draft={draft}
                        onChange={change}
                        base={base}
                        disabled={saving}
                        endingError={taken ?? (tried ? errors.shortCode : null)}
                        endingHint="Leave it empty and one is made up for you."
                    />
                </div>
            )}
        </section>
    );
}
