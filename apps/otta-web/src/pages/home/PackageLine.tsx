import { Button, cn } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import index from 'virtual:package-index';
import { rowsPath, type Word } from './thread';

/** Read from the packages themselves (vite.package-index.ts), with the other direction of each connection filled in. */
export const PACKAGES = index.map((pkg) => ({
    ...pkg,
    usedBy: index.filter((other) => other.uses.includes(pkg.name)).map((other) => other.name),
}));
const START = PACKAGES.find((pkg) => pkg.name === 'ottablog') ?? PACKAGES[0];

/** Every package as one paragraph. Pick one, and a single line runs through everything it works with. */
export function PackageLine() {
    const [picked, setPicked] = useState(START);
    const [thread, setThread] = useState('');
    const field = useRef<HTMLDivElement>(null);
    const related = useMemo(() => new Set([picked.name, ...picked.uses, ...picked.usedBy]), [picked]);

    useEffect(() => {
        const el = field.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const measure = () => {
            const box = el.getBoundingClientRect();
            const words = [...el.querySelectorAll<HTMLElement>('[data-package]')].map((word): Word => {
                const rect = word.getBoundingClientRect();
                return {
                    left: rect.left - box.left,
                    right: rect.right - box.left,
                    y: rect.bottom - box.top,
                    on: related.has(word.dataset.package ?? ''),
                };
            });
            const gap = parseFloat(getComputedStyle(el).rowGap) || 10;
            setThread(rowsPath(words, { drop: gap * 0.45, margin: Math.min(12, gap) }));
        };
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [related]);

    // One tab stop for the whole field: arrows walk it, as in any single choice
    const walk = (event: KeyboardEvent<HTMLDivElement>) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = PACKAGES[(PACKAGES.indexOf(picked) + step + PACKAGES.length) % PACKAGES.length];
        setPicked(next);
        field.current?.querySelector<HTMLElement>(`[data-package="${next.name}"]`)?.focus();
    };

    return (
        <div className="flex flex-col gap-8">
            <div
                ref={field}
                role="radiogroup"
                aria-label="Packages"
                onKeyDown={walk}
                className="relative flex flex-wrap gap-x-[0.7em] gap-y-[0.45em] font-heading text-[clamp(1.125rem,2.15vw,1.75rem)] font-medium leading-[1.3] tracking-[-0.035em]"
            >
                <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible">
                    <path key={picked.name} d={thread} pathLength={1} className="home-thread" />
                </svg>
                {PACKAGES.map((pkg) => (
                    <button
                        key={pkg.name}
                        type="button"
                        role="radio"
                        data-package={pkg.name}
                        aria-checked={pkg === picked}
                        tabIndex={pkg === picked ? 0 : -1}
                        onClick={() => setPicked(pkg)}
                        onPointerEnter={(event) => event.pointerType === 'mouse' && setPicked(pkg)}
                        className={cn(
                            'relative rounded-sm transition duration-normal ease-theme',
                            pkg === picked
                                ? 'home-bead z-10 text-primary-foreground'
                                : related.has(pkg.name)
                                  ? 'home-over-line text-foreground'
                                  : 'home-over-line text-faint-foreground hover:text-foreground',
                        )}
                    >
                        {pkg.name}
                    </button>
                ))}
            </div>

            <div className="grid gap-x-12 gap-y-4 border-t pt-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                {/* Three lines are kept free, so walking the field never moves the page */}
                <div aria-live="polite" className="min-h-[8rem] max-w-[62ch] sm:min-h-[7.5rem]">
                    <p
                        key={picked.name}
                        className="home-row font-heading text-2xl font-semibold leading-tight tracking-[-0.04em] sm:text-3xl"
                    >
                        <span className="text-muted-foreground">@ottabase/</span>
                        {picked.name}
                    </p>
                    <p className="mt-2 line-clamp-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
                        {picked.what}
                    </p>
                    <p className="mt-1 text-[0.9375rem] tabular-nums text-muted-foreground">
                        {connections(picked.uses.length, picked.usedBy.length)}
                    </p>
                </div>
                <Button asChild variant="outline" className="w-fit">
                    <Link to="/docs/$" params={{ _splat: `packages/${picked.name}` }}>
                        Read its docs
                    </Link>
                </Button>
            </div>
        </div>
    );
}

function connections(uses: number, usedBy: number): string {
    if (uses === 0 && usedBy === 0) return 'Stands on its own.';
    const parts = [uses > 0 && `Builds on ${uses} of the others`, usedBy > 0 && `${usedBy} build on it`].filter(
        Boolean,
    );
    return `${parts.join('. ')}.`;
}
