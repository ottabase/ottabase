import { Button, cn } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Code2, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface StageProps {
    /** What this shows, in a few words. */
    title?: ReactNode;
    /** What to try. One sentence, and only when the thing does not say it itself. */
    description?: ReactNode;
    /** The live thing. */
    children: ReactNode;
    /** Its knobs, docked under it: kit controls with short labels (see `StageControl`). */
    controls?: ReactNode;
    /** The code that makes what is on the stage, behind a button. Keep it true to `controls`: build it from their state. */
    code?: string;
    language?: string;
    /** The child sits edge to edge (a split pane, a map, a calendar) instead of padded and centred. */
    bleed?: boolean;
    /** `false` leaves out the button that shows the stage in the dark: what is on it chooses light or dark itself. */
    darkSwitch?: boolean;
    className?: string;
}

/**
 * Where a demo shows the thing itself: a large quiet surface with the working component on it, its knobs docked below and
 * its code one press away. Lead a demo page with one. A stage can be seen in the dark without leaving a light page.
 */
export function Stage({
    title,
    description,
    children,
    controls,
    code,
    language = 'tsx',
    bleed = false,
    darkSwitch = true,
    className,
}: StageProps) {
    const { resolvedTheme } = useTheme();
    const [dark, setDark] = useState(false);
    const [showCode, setShowCode] = useState(false);
    // Highlighting is work: it starts at the first look, and the code stays for the closing movement
    const [codeSeen, setCodeSeen] = useState(false);
    const codeId = useId();
    const codePanel = useRef<HTMLDivElement>(null);

    // The code opens under the stage, which on most screens is below the fold: go there with it. Measured from what it
    // will be, so the page moves while the panel opens and not after it.
    useEffect(() => {
        const panel = codePanel.current;
        if (!showCode || !panel) return;
        const top = panel.getBoundingClientRect().top;
        const below = top + (panel.firstElementChild?.scrollHeight ?? 0) + 16 - window.innerHeight;
        if (below <= 0) return;
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        // Code longer than the window starts under the header instead of ending at the foot
        window.scrollBy({ top: Math.min(below, top - 120), behavior: still ? 'instant' : 'smooth' });
    }, [showCode]);
    const pageIsDark = resolvedTheme === 'dark';

    return (
        <section data-slot="stage" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <div className="flex min-w-0 flex-col gap-1">
                    {title && <h2 className="text-xl font-semibold tracking-[-0.03em]">{title}</h2>}
                    {description && (
                        <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
                    )}
                </div>
                <div className="flex items-center gap-1">
                    {darkSwitch && !pageIsDark && (
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-pressed={dark}
                            aria-label="Show it in the dark"
                            title="Show it in the dark"
                            onClick={() => setDark((value) => !value)}
                        >
                            {dark ? <Sun className="draw-line" /> : <Moon className="draw-line" />}
                        </Button>
                    )}
                    {code && (
                        <Button
                            variant="ghost"
                            size="sm"
                            aria-expanded={showCode}
                            aria-controls={codeId}
                            onClick={() => {
                                setCodeSeen(true);
                                setShowCode((value) => !value);
                            }}
                        >
                            <Code2 className="draw-line" />
                            {showCode ? 'Hide code' : 'Code'}
                        </Button>
                    )}
                </div>
            </div>

            <div className="overflow-hidden rounded-2xl border">
                <div
                    className={cn(
                        'relative bg-background text-foreground transition-colors duration-slow ease-theme',
                        !bleed && 'flex min-h-56 flex-col items-center justify-center p-6 sm:p-10',
                        dark && !pageIsDark && 'dark',
                        className,
                    )}
                >
                    {children}
                </div>
                {controls && (
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t bg-card px-4 py-3 sm:px-5">
                        {controls}
                    </div>
                )}
                {code && (
                    // 0fr to 1fr: the height animates without measuring it
                    <div
                        ref={codePanel}
                        id={codeId}
                        inert={!showCode}
                        className={cn(
                            'grid transition-[grid-template-rows] duration-slow ease-theme',
                            showCode ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                        )}
                    >
                        <div className="min-h-0 overflow-hidden [&_[data-slot=code-block]]:rounded-none [&_[data-slot=code-block]]:border-0 [&_[data-slot=code-block]]:border-t">
                            {codeSeen && <CodeBlock code={code} language={language} />}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}

/** One knob in a stage's dock: a short label beside any kit control. */
export function StageControl({
    label,
    htmlFor,
    children,
    className,
}: {
    label: string;
    htmlFor?: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('flex items-center gap-2.5 text-sm', className)}>
            <label htmlFor={htmlFor} className="font-medium text-muted-foreground">
                {label}
            </label>
            {children}
        </div>
    );
}

/** What is worth knowing, after the thing has been seen: short facts in two or three columns, no boxes and no bullets. */
export function Facts({ items }: { items: { title: string; text: ReactNode }[] }) {
    return (
        <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
                <div key={item.title} className="flex flex-col gap-1.5 border-t border-input pt-3">
                    <dt className="font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]">{item.title}</dt>
                    <dd className="text-sm leading-relaxed text-muted-foreground">{item.text}</dd>
                </div>
            ))}
        </dl>
    );
}
