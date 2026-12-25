/**
 * The frame every writing page shares (articles, thoughts, photo journals).
 *
 * The page is the paper: a title and text in the reader's own type, and nothing boxed. Around it there is one thin bar,
 * which always says what state the post is in and holds its one primary action, and a details panel that is out of the
 * way until it is asked for. The panel stays mounted while closed: its fields keep their state and their place.
 */
import { useSheetBleed } from '@/hooks/useSheetBleed';
import { RelativeTime } from '@/components/RelativeTime';
import { Button, cn, Spinner } from '@ottabase/ui';
import { Check, PanelRight, X } from 'lucide-react';
import {
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
    type ComponentProps,
    type ReactNode,
} from 'react';

/** Where the work stands. `new` is a post nobody has written in yet. */
export type SaveStatus = 'new' | 'dirty' | 'saving' | 'saved' | 'failed';

const DETAILS_KEY = 'ottabase.editor.details';
/** From this width the panel sits beside the page; below it, it slides over. The classes below say 1360 too. */
const DOCKED = '(min-width: 1360px)';

/** Whether the details panel is open. The choice is remembered, and only reopens by itself where there is room for it. */
export function useDetailsPanel() {
    const [open, setOpen] = useState(() => {
        try {
            return localStorage.getItem(DETAILS_KEY) === 'open' && window.matchMedia(DOCKED).matches;
        } catch {
            return false;
        }
    });
    const change = useCallback((next: boolean) => {
        setOpen(next);
        try {
            localStorage.setItem(DETAILS_KEY, next ? 'open' : 'closed');
        } catch {
            // Private windows refuse storage; the panel still opens
        }
    }, []);
    return [open, change] as const;
}

/** Ctrl or Cmd and S saves, from anywhere on the page. */
export function useSaveShortcut(save: () => void, enabled: boolean) {
    const latest = useRef(save);
    latest.current = save;
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key?.toLowerCase() !== 's' || !(event.ctrlKey || event.metaKey) || event.altKey) return;
            // The browser's own "save this web page" is never what someone writing means
            event.preventDefault();
            if (enabled) latest.current();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [enabled]);
}

const SAVE_WORDS: Record<SaveStatus, string> = {
    new: '',
    dirty: 'Unsaved changes',
    saving: 'Saving',
    saved: 'Saved',
    failed: 'Not saved',
};

/** Saved, saving or not, in one quiet line. The tick draws itself when a save lands. */
export function SaveState({ status, at }: { status: SaveStatus; at?: string | number | Date | null }) {
    if (status === 'new') return null;
    return (
        <span
            role="status"
            data-save={status}
            title={SAVE_WORDS[status]}
            className={cn(
                'inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-sm',
                status === 'failed' ? 'font-medium text-destructive-text' : 'text-muted-foreground',
            )}
        >
            {status === 'saving' ? (
                <Spinner className="size-3.5 shrink-0" />
            ) : status === 'saved' ? (
                <Check key="saved" aria-hidden="true" className="draw-in size-4 shrink-0 text-success-text" />
            ) : (
                <span
                    aria-hidden="true"
                    className={cn(
                        'size-2 shrink-0 rounded-full border-[1.5px]',
                        status === 'failed' ? 'border-destructive bg-destructive' : 'border-warning',
                    )}
                />
            )}
            <span className="max-sm:sr-only">
                {SAVE_WORDS[status]}
                {status === 'saved' && at ? (
                    <span>
                        {' '}
                        <RelativeTime value={at} />
                    </span>
                ) : null}
            </span>
        </span>
    );
}

export interface EditorFrameProps {
    /** Names the page for a screen reader; the title field is what everyone else reads. */
    heading: string;
    /** The post's state: a chip, and a language when there is more than one. */
    status?: ReactNode;
    save: { status: SaveStatus; at?: string | number | Date | null };
    /** Tools that act on the text. */
    tools?: ReactNode;
    /** Save and publish. One primary. */
    actions?: ReactNode;
    /** The details panel's content. */
    details?: ReactNode;
    detailsOpen: boolean;
    onDetailsOpenChange: (open: boolean) => void;
    children: ReactNode;
}

export function EditorFrame({
    heading,
    status,
    save,
    tools,
    actions,
    details,
    detailsOpen,
    onDetailsOpenChange,
    children,
}: EditorFrameProps) {
    const pageRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLElement>(null);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const panelId = useId();
    useSheetBleed(pageRef);

    const toggle = (open: boolean) => {
        onDetailsOpenChange(open);
        // The keyboard follows the panel in, and comes back to the button that opened it
        if (open) requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
        else toggleRef.current?.focus({ preventScroll: true });
    };

    return (
        <div ref={pageRef} data-slot="editor-frame" className="[--editor-bar:3.5rem] [--editor-top:var(--page-top)]">
            <h1 className="sr-only">{heading}</h1>

            <div
                data-slot="editor-bar"
                className="sticky top-[var(--editor-top)] z-20 flex h-[var(--editor-bar)] items-center gap-2 bg-card px-4 lg:rounded-tl-2xl md:px-6"
            >
                <div className="flex min-w-0 items-center gap-2.5">
                    {status}
                    <SaveState status={save.status} at={save.at} />
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1">{tools}</div>
                {details && (
                    <Button
                        ref={toggleRef}
                        variant="ghost"
                        size="sm"
                        aria-expanded={detailsOpen}
                        aria-controls={panelId}
                        onClick={() => toggle(!detailsOpen)}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape' && detailsOpen) toggle(false);
                        }}
                        className={cn('max-sm:size-9 max-sm:px-0', detailsOpen && 'bg-accent text-accent-foreground')}
                    >
                        <PanelRight className="draw-line" />
                        <span className="max-sm:sr-only">Details</span>
                    </Button>
                )}
                <div className="flex shrink-0 items-center gap-2">{actions}</div>

                {/* The bar's edge is the save itself: a line that runs while it is under way and closes when it lands */}
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-border" />
                <span
                    aria-hidden="true"
                    data-save={save.status}
                    className="absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 bg-primary opacity-0 motion-reduce:hidden data-[save=saved]:scale-x-100 data-[save=saving]:scale-x-[0.8] data-[save=saving]:opacity-100 data-[save=saved]:[transition:transform_240ms_var(--ease),opacity_600ms_ease_260ms] data-[save=saving]:[transition:transform_1600ms_var(--ease)]"
                />
            </div>

            <div className="flex items-start">
                <div className="min-w-0 flex-1 px-5 sm:px-10 md:px-16">
                    <div className="mx-auto w-full max-w-[46rem] pb-24 pt-10 md:pt-16">{children}</div>
                </div>

                {details && (
                    <aside
                        ref={panelRef}
                        id={panelId}
                        tabIndex={-1}
                        aria-label="Post details"
                        inert={!detailsOpen}
                        data-open={detailsOpen || undefined}
                        onKeyDown={(event) => {
                            if (event.key !== 'Escape' || event.defaultPrevented) return;
                            toggle(false);
                        }}
                        className={cn(
                            'z-10 overflow-hidden bg-card outline-hidden duration-slow ease-theme',
                            // Docked: part of the page, it takes its width from the paper
                            'min-[1360px]:sticky min-[1360px]:top-[calc(var(--editor-top)+var(--editor-bar))] min-[1360px]:h-[calc(100dvh-var(--editor-top)-var(--editor-bar))] min-[1360px]:w-0 min-[1360px]:shrink-0 min-[1360px]:transition-[width]',
                            detailsOpen && 'min-[1360px]:w-80 min-[1360px]:border-l',
                            // Over the page: it slides in from the edge it closes to
                            'max-[1359px]:fixed max-[1359px]:bottom-0 max-[1359px]:right-0 max-[1359px]:top-[calc(var(--editor-top)+var(--editor-bar))] max-[1359px]:w-[min(24rem,100vw)] max-[1359px]:border-l max-[1359px]:shadow-xl',
                            // Hidden only once it has left, and shown at once: a panel still hidden cannot take the focus
                            detailsOpen
                                ? 'max-[1359px]:transition-transform'
                                : 'max-[1359px]:invisible max-[1359px]:translate-x-full max-[1359px]:[transition:transform_var(--duration-slow)_var(--ease),visibility_0s_var(--duration-slow)]',
                        )}
                    >
                        <div className="flex h-full w-full flex-col min-[1360px]:w-80">
                            <div className="flex shrink-0 items-center justify-between py-3 pl-5 pr-3 min-[1360px]:hidden">
                                <h2 className="font-heading text-base font-semibold tracking-[-0.02em]">Details</h2>
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Close details"
                                    onClick={() => toggle(false)}
                                >
                                    <X />
                                </Button>
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-16 min-[1360px]:pt-2">
                                {details}
                            </div>
                        </div>
                    </aside>
                )}
            </div>
        </div>
    );
}

export interface TitleFieldProps extends Omit<ComponentProps<'textarea'>, 'onChange' | 'value'> {
    value: string;
    onValueChange: (value: string) => void;
    /** Enter leaves the title for the text. */
    onDone?: () => void;
    error?: string | null;
}

/** The title, set as the reader sees it. It grows with the words, and a title is one line of thought: Enter moves on. */
export function TitleField({
    value,
    onValueChange,
    onDone,
    error,
    className,
    onKeyDown,
    ref,
    ...props
}: TitleFieldProps) {
    const own = useRef<HTMLTextAreaElement>(null);
    const errorId = useId();

    useLayoutEffect(() => {
        const field = own.current;
        if (!field) return;
        const fit = () => {
            field.style.height = 'auto';
            field.style.height = `${field.scrollHeight}px`;
        };
        fit();
        if (typeof ResizeObserver === 'undefined') return;
        // A narrower column wraps the title onto more lines. Watch the width only, or our own height change loops back.
        let width = field.clientWidth;
        const watch = new ResizeObserver(() => {
            if (field.clientWidth === width) return;
            width = field.clientWidth;
            fit();
        });
        watch.observe(field);
        return () => watch.disconnect();
    }, [value]);

    return (
        <div>
            <textarea
                ref={(node) => {
                    own.current = node;
                    if (typeof ref === 'function') ref(node);
                    else if (ref) ref.current = node;
                }}
                rows={1}
                value={value}
                aria-label="Title"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                placeholder="Title"
                onChange={(event) => onValueChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
                onKeyDown={(event) => {
                    onKeyDown?.(event);
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.defaultPrevented) return;
                    event.preventDefault();
                    onDone?.();
                }}
                className={cn(
                    'block w-full resize-none overflow-hidden border-0 bg-transparent p-0 outline-hidden placeholder:text-faint-foreground focus:outline-hidden focus-visible:outline-hidden',
                    className,
                )}
                {...props}
            />
            {error && (
                <p id={errorId} role="alert" className="mt-2 text-sm text-destructive-text">
                    {error}
                </p>
            )}
        </div>
    );
}

/** Puts the cursor in a canvas: its first line, or the end of its last. */
export function focusText(canvas: HTMLElement | null, where: 'first' | 'last' = 'first') {
    const lines = canvas?.querySelectorAll<HTMLElement>('.ce-block [contenteditable="true"]');
    const line = where === 'first' ? lines?.[0] : lines?.[lines.length - 1];
    if (!line) return;
    line.focus();
    if (where === 'first') return;
    const range = document.createRange();
    range.selectNodeContents(line);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
}

/** The line under the title, in the reader's type. It grows with the words and has no box: it is part of the page. */
export function LeadField({ className, ...props }: ComponentProps<'textarea'>) {
    return (
        <textarea
            rows={1}
            {...props}
            className={cn(
                'block w-full resize-none border-0 bg-transparent p-0 outline-hidden [field-sizing:content] placeholder:text-faint-foreground focus:outline-hidden',
                className,
            )}
        />
    );
}

/** A part of the details panel that is always open. */
export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
    const id = useId();
    return (
        <section aria-labelledby={id} className="flex flex-col gap-5 border-b pb-6 pt-4 last:border-b-0">
            <h3 id={id} className="font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]">
                {title}
            </h3>
            {children}
        </section>
    );
}

export interface DetailRowProps {
    title: string;
    /** The answer as it stands, so a closed row still tells you. */
    answer?: ReactNode;
    /** The answer needs a look: too long, not set where it should be. */
    attention?: boolean;
    defaultOpen?: boolean;
    children: ReactNode;
}

/** One question about the post, and its answer. Press it to change the answer. */
export function DetailRow({ title, answer, attention, defaultOpen = false, children }: DetailRowProps) {
    const [open, setOpen] = useState(defaultOpen);
    const id = useId();
    return (
        <div data-slot="detail-row" className="border-b last:border-b-0">
            <h3>
                <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={id}
                    onClick={() => setOpen((value) => !value)}
                    className="group/row flex min-h-14 w-full items-center gap-3 py-2.5 text-left font-sans tracking-normal"
                >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-medium transition duration-fast ease-theme group-hover/row:text-accent-foreground">
                            {title}
                        </span>
                        {answer !== undefined && answer !== null && answer !== '' && (
                            <span
                                className={cn(
                                    'block truncate text-[0.8125rem] font-normal',
                                    attention ? 'text-warning-text' : 'text-muted-foreground',
                                )}
                            >
                                {answer}
                            </span>
                        )}
                    </span>
                    {/* The accordion's own mark: a plus whose upright lies down when it opens */}
                    <span
                        aria-hidden="true"
                        className="relative size-3 shrink-0 text-muted-foreground before:absolute before:inset-x-0 before:top-1/2 before:h-[1.5px] before:-translate-y-1/2 before:rounded-full before:bg-current after:absolute after:inset-x-0 after:top-1/2 after:h-[1.5px] after:-translate-y-1/2 after:rotate-90 after:rounded-full after:bg-current after:transition-transform after:duration-slow after:ease-theme group-hover/row:text-accent-foreground group-aria-expanded/row:after:rotate-0"
                    />
                </button>
            </h3>
            {/* 0fr to 1fr: the height animates without measuring it, and what is inside stays mounted */}
            <div
                id={id}
                inert={!open}
                className={cn(
                    'grid transition-[grid-template-rows] duration-slow ease-theme',
                    open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                )}
            >
                <div className="min-h-0 overflow-hidden">
                    {/* -mx and px: a focus halo is 3px wide and must not be cut by the fold */}
                    <div className="-mx-1 flex flex-col gap-4 px-1 pb-5 pt-1.5">{children}</div>
                </div>
            </div>
        </div>
    );
}
