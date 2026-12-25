import { SEOHead } from '@/components/SEOHead';
import { CopyButton } from '@ottabase/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { demoAt } from './demoItems';

export interface DemoPageHeaderProps {
    /** Only for a page with no entry of its own in `demoItems`. Every other one goes by its name there. */
    title?: string;
    /** One or two sentences: what it does for the app, in plain words. */
    description?: string;
    /** Controls or a status beside the title on wider screens. */
    actions?: ReactNode;
}

/**
 * The head of every /demo/* page: the name, what it is for, and the package it comes from as something you can copy. The
 * name, the package and its docs link come from the page's entry in `demoItems`, so the rail, the page and the browser's
 * tab say the same.
 *
 * Put it first in a `flex flex-col gap-12` page, then lead with a `Stage`: the thing itself, working. Facts and options
 * come after it.
 */
export function DemoPageHeader({ title, description, actions }: DemoPageHeaderProps) {
    const { pathname } = useLocation();
    const item = demoAt(pathname);
    const pkg = item?.pkg;
    const name = title ?? item?.label;
    return (
        <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <SEOHead title={name} description={description} />
            <div className="flex min-w-0 flex-col gap-3">
                <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-[-0.045em] sm:text-5xl">
                    {name}
                </h1>
                {description ? (
                    <p className="max-w-[62ch] text-pretty text-[1.0625rem] leading-relaxed text-muted-foreground">
                        {description}
                    </p>
                ) : null}
                {pkg && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-sm">
                        <span className="inline-flex h-7.5 items-center gap-0.5 rounded-md border bg-background pl-2.5 font-mono text-[0.8125rem]">
                            @ottabase/{pkg}
                            <CopyButton value={`@ottabase/${pkg}`} label="package name" className="size-7" />
                        </span>
                        <Link
                            to={'/docs/$' as never}
                            params={{ _splat: `packages/${pkg}` } as never}
                            className="inline-flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground"
                        >
                            <BookOpen className="draw-line size-4" />
                            <span className="link-line">Read the docs</span>
                        </Link>
                    </div>
                )}
            </div>
            {/* As high as the package's row, so a chip here is level with it */}
            {actions ? <div className="flex min-h-7.5 shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
    );
}
