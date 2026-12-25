import { cn, Dialog, DialogOverlay, DialogTitle, Kbd } from '@ottabase/ui';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { IconAlertCircle, IconSearch, IconX } from '@tabler/icons-react';
import React, { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rankSpotlightResults } from './rank';
import type { SpotlightProps, SpotlightResult, SpotlightSearch } from './types';

const NONE: SpotlightResult[] = [];
const NO_SOURCES: SpotlightSearch[] = [];

function defaultRenderResult(result: SpotlightResult, _index: number, isSelected: boolean) {
    return (
        <div
            className={cn(
                'flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-foreground',
                isSelected && 'bg-accent text-accent-foreground',
            )}
        >
            {result.icon && (
                <span
                    className={cn(
                        'flex size-5 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-[18px]',
                        isSelected && 'text-accent-foreground',
                    )}
                >
                    {result.icon}
                </span>
            )}
            <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
                <span className="shrink-0 text-sm font-medium">{result.label}</span>
                {result.description && (
                    <span className="truncate text-[0.8125rem] text-muted-foreground">{result.description}</span>
                )}
            </span>
            {result.hint && <span className="shrink-0 text-xs text-muted-foreground">{result.hint}</span>}
        </div>
    );
}

/** What a search somewhere else answered, and to which words. */
interface Answer {
    query: string;
    results: SpotlightResult[];
}

/**
 * Asks after the typing stops, one question at a time: newer words stop the one that is out. Until the next answer is
 * here, what still fits of the last one stays, so rows do not blink while somebody types.
 */
function useAnswer(
    ask: ((query: string, signal: AbortSignal) => Promise<SpotlightResult[]>) | undefined,
    query: string,
    wait: number,
) {
    const [answer, setAnswer] = useState<Answer | null>(null);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        setError(null);
        if (!ask || !query) {
            setAnswer(null);
            return;
        }
        const stop = new AbortController();
        const timer = setTimeout(() => {
            ask(query, stop.signal).then(
                (results) => {
                    if (!stop.signal.aborted) setAnswer({ query, results });
                },
                (problem: unknown) => {
                    if (stop.signal.aborted) return;
                    setError(problem instanceof Error ? problem : new Error(String(problem)));
                },
            );
        }, wait);
        return () => {
            clearTimeout(timer);
            stop.abort();
        };
    }, [ask, query, wait]);

    const fresh = answer?.query === query;
    const results = useMemo(
        () => (!answer ? NONE : fresh ? answer.results : rankSpotlightResults(answer.results, query)),
        [answer, fresh, query],
    );
    return { results, waiting: Boolean(ask && query) && !error && !fresh, error };
}

export function Spotlight({
    open: openProp,
    onOpenChange,
    placeholder = 'Search',
    emptyMessage = (query) => `Nothing called “${query}”`,
    loadingMessage = 'Searching',
    errorMessage = 'The search did not work. Try again in a moment.',
    onSearch,
    alsoSearch = NO_SOURCES,
    renderResult = defaultRenderResult,
    renderLoading,
    renderEmpty,
    renderError,
    maxResults = 50,
    searchDebounceMs = 300,
    minQueryLength = 0,
    onQueryChange,
    onResultSelect,
    defaultResults = NONE,
    className,
    overlayClassName,
}: SpotlightProps) {
    const [internalOpen, setInternalOpen] = useState(false);
    const [typed, setTyped] = useState('');
    /** The row somebody moved to. Rows that arrive later do not take it away. */
    const [picked, setPicked] = useState<string | null>(null);
    const listId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const resultsRef = useRef<HTMLDivElement>(null);
    const onQueryChangeRef = useRef(onQueryChange);
    onQueryChangeRef.current = onQueryChange;

    const open = openProp ?? internalOpen;
    const setOpen = useCallback(
        (value: boolean) => {
            if (onOpenChange) onOpenChange(value);
            else setInternalOpen(value);
        },
        [onOpenChange],
    );

    const query = typed.trim();
    const asked = open && query.length >= Math.max(1, minQueryLength) ? query : '';

    // Entries at hand are the index: answered at once, and again when more of them arrive
    const own = useMemo(() => {
        if (query && (onSearch || !asked)) return NONE;
        return rankSpotlightResults(defaultResults, query, maxResults);
    }, [defaultResults, query, asked, onSearch, maxResults]);

    const instead = useMemo(
        () =>
            onSearch
                ? async (words: string, signal: AbortSignal) => (await onSearch(words, signal)) ?? NONE
                : undefined,
        [onSearch],
    );
    // One that fails is left out: what is at hand is still an answer
    const beside = useMemo(
        () =>
            alsoSearch.length > 0
                ? async (words: string, signal: AbortSignal) =>
                      (
                          await Promise.all(
                              alsoSearch
                                  .map(async (search) => search(words, signal))
                                  .map((one) => one.catch(() => NONE)),
                          )
                      ).flat()
                : undefined,
        [alsoSearch],
    );
    const answered = useAnswer(instead, asked, searchDebounceMs);
    const more = useAnswer(beside, asked, searchDebounceMs);
    const error = answered.error;

    const found = useMemo(() => {
        const rows = [...own, ...answered.results].slice(0, maxResults);
        const known = new Set(rows.map((row) => row.id));
        return [...rows, ...more.results.filter((row) => !known.has(row.id))];
    }, [own, answered.results, more.results, maxResults]);
    const waiting = answered.waiting || (found.length === 0 && more.waiting);
    const nothing = !waiting && !error && asked !== '' && found.length === 0;
    // Where to look instead, for somebody who found nothing
    const results = useMemo(
        () => (nothing ? defaultResults.filter((result) => result.fallback) : waiting || error ? NONE : found),
        [nothing, waiting, error, found, defaultResults],
    );

    const at = results.findIndex((result) => result.id === picked);
    const selectedIndex = at >= 0 ? at : results.length > 0 ? 0 : -1;
    const select = (index: number) => setPicked(results[index]?.id ?? null);

    useEffect(() => {
        setPicked(null);
        onQueryChangeRef.current?.(typed);
    }, [typed]);

    // Before it is painted: the panel never opens on the last visit's words
    useLayoutEffect(() => {
        if (open) setTyped('');
    }, [open]);

    const run = (result: SpotlightResult) => {
        onResultSelect?.(result);
        result.onSelect?.();
        setOpen(false);
    };

    const handleKeyDown = (event: React.KeyboardEvent) => {
        // The other controls in the panel keep their own keys: Enter on "Clear search" clears
        if (event.target !== inputRef.current || event.nativeEvent.isComposing) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            // The list wraps: down from the last row is the first, up from the first is the last.
            const step = event.key === 'ArrowDown' ? 1 : -1;
            if (results.length) select((selectedIndex + step + results.length) % results.length);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            if (results[selectedIndex]) run(results[selectedIndex]);
        }
    };

    useEffect(() => {
        const row = resultsRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
        // The first row brings its group's name along
        if (selectedIndex === 0) resultsRef.current?.scrollTo?.({ top: 0 });
        else row?.scrollIntoView?.({ block: 'nearest' });
    }, [selectedIndex]);

    const emptyText = typeof emptyMessage === 'function' ? emptyMessage(query) : emptyMessage;

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogPrimitive.Portal>
                <DialogOverlay className={cn('bg-overlay/40', overlayClassName)} />
                <DialogPrimitive.Content
                    className={cn(
                        'fixed left-[50%] top-[12vh] z-50 w-[calc(100%-2rem)] max-w-[40rem] translate-x-[-50%] translate-y-0 gap-0 overflow-hidden p-0',
                        // On a phone the keyboard takes the lower half: the panel starts at the top of the window
                        'max-sm:top-3 max-sm:w-[calc(100%-1.5rem)]',
                        'rounded-xl border bg-popover text-popover-foreground shadow-xl',
                        'data-[state=open]:animate-in data-[state=closed]:animate-out',
                        'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
                        'data-[state=closed]:zoom-out-98 data-[state=open]:zoom-in-98',
                        'data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2',
                        'duration-fast ease-theme',
                        className,
                    )}
                    onKeyDown={handleKeyDown}
                    onOpenAutoFocus={(event) => {
                        event.preventDefault();
                        inputRef.current?.focus();
                    }}
                    aria-describedby={undefined}
                >
                    <DialogTitle className="sr-only">Search</DialogTitle>
                    <div className="flex h-14 items-center gap-3 border-b px-4 has-[input:focus-visible]:border-input">
                        <IconSearch className="size-5 shrink-0 text-muted-foreground" />
                        <input
                            ref={inputRef}
                            type="text"
                            inputMode="search"
                            enterKeyHint="go"
                            autoComplete="off"
                            spellCheck={false}
                            value={typed}
                            onChange={(event) => setTyped(event.target.value)}
                            placeholder={placeholder}
                            className="min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-faint-foreground"
                            role="combobox"
                            aria-expanded={results.length > 0}
                            aria-controls={results.length > 0 ? listId : undefined}
                            aria-activedescendant={selectedIndex >= 0 ? `${listId}-${selectedIndex}` : undefined}
                            aria-autocomplete="list"
                            aria-label={placeholder}
                        />
                        {typed ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setTyped('');
                                    inputRef.current?.focus();
                                }}
                                className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition duration-fast ease-theme hover:bg-muted hover:text-foreground"
                                aria-label="Clear search"
                            >
                                <IconX className="size-4" />
                            </button>
                        ) : (
                            <Kbd live="Escape" className="pointer-coarse:hidden">
                                Esc
                            </Kbd>
                        )}
                        {/* A finger has no Escape key */}
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="-mr-2 hidden h-11 shrink-0 items-center rounded-md px-2 text-sm font-medium text-accent-foreground pointer-coarse:flex"
                        >
                            Cancel
                        </button>
                    </div>

                    {/* Read out when the typing stops; what is on screen is in the list below */}
                    <div role="status" className="sr-only">
                        {asked &&
                            !error &&
                            (waiting ? loadingMessage : nothing ? emptyText : `${results.length} found`)}
                    </div>

                    <div
                        ref={resultsRef}
                        className="max-h-[min(26rem,60vh)] overflow-y-auto overflow-x-hidden overscroll-contain max-sm:max-h-[60dvh]"
                    >
                        {error ? (
                            (renderError?.(error) ?? (
                                <p
                                    role="alert"
                                    className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-destructive-text"
                                >
                                    <IconAlertCircle className="size-4 shrink-0" />
                                    {errorMessage}
                                </p>
                            ))
                        ) : waiting ? (
                            (renderLoading?.() ?? (
                                <p aria-hidden="true" className="px-4 py-10 text-center text-sm text-muted-foreground">
                                    {loadingMessage}
                                </p>
                            ))
                        ) : (
                            <>
                                {nothing &&
                                    (renderEmpty?.(query) ?? (
                                        <p
                                            aria-hidden="true"
                                            className={cn(
                                                'text-pretty px-5 text-sm text-muted-foreground [overflow-wrap:anywhere]',
                                                results.length > 0 ? 'border-b py-4' : 'py-10 text-center',
                                            )}
                                        >
                                            {emptyText}
                                        </p>
                                    ))}
                                {results.length > 0 && (
                                    <div id={listId} role="listbox" aria-label="Results" className="p-2">
                                        {results.map((result, index) => (
                                            <Fragment key={result.id}>
                                                {!nothing &&
                                                    result.group &&
                                                    result.group !== results[index - 1]?.group && (
                                                        <div
                                                            role="presentation"
                                                            className="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground first:pt-1"
                                                        >
                                                            {result.group}
                                                        </div>
                                                    )}
                                                <div
                                                    id={`${listId}-${index}`}
                                                    role="option"
                                                    aria-selected={index === selectedIndex}
                                                    data-index={index}
                                                    onClick={() => run(result)}
                                                    // Move, not enter: a list that scrolls under a resting pointer keeps its selection
                                                    onMouseMove={() => index !== selectedIndex && select(index)}
                                                >
                                                    {renderResult(result, index, index === selectedIndex)}
                                                </div>
                                            </Fragment>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {results.length > 0 && (
                        <div
                            aria-hidden="true"
                            className="hidden items-center gap-4 border-t bg-muted px-4 py-2 text-xs text-muted-foreground sm:flex pointer-coarse:hidden"
                        >
                            <span className="flex items-center gap-1.5">
                                <Kbd live="ArrowUp">↑</Kbd>
                                <Kbd live="ArrowDown">↓</Kbd> to move
                            </span>
                            <span className="flex items-center gap-1.5">
                                <Kbd live="Enter">↵</Kbd> to open
                            </span>
                        </div>
                    )}
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </Dialog>
    );
}
