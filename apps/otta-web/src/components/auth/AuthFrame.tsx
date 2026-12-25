import { BrandName } from '@/components/BrandName';
import { PluckLine } from '@/components/PluckLine';
import { usePageTitle } from '@/components/SEOHead';
import { useAppBrand } from '@/hooks/useAppBrand';
import { ControlsSection } from '@/ottabase/components/layout/ControlsSection';
import { useLayoutMeta } from '@ottabase/ottalayout/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

/** A line that wanders in from one edge, loops twice and leaves by the other. */
const LINE =
    'M-40 566C96 560 178 470 176 356C174 250 74 236 78 322C82 420 268 470 372 356C462 258 430 128 330 138C226 148 240 312 356 370C470 426 566 372 646 250';

/**
 * The frame of every signed-out page (sign in, sign up, two-factor, reset, verify). It takes the whole window: no header,
 * no links, one thing to do. The form sits on plain ground at reading width; beside it on wide screens is a stage in the
 * brand's own colour with a line that answers the pointer. The app's name is the way back.
 */
export function AuthFrame({
    title,
    page = title,
    description,
    footer,
    children,
}: {
    title: string;
    /** What the browser tab calls it, where the title is a greeting. */
    page?: string;
    description?: ReactNode;
    /** The way out: "Already have an account? Sign in". */
    footer?: ReactNode;
    children: ReactNode;
}) {
    useLayoutMeta({
        header: 'none',
        navigation: 'none',
        contentWidth: 'full',
        containerPadding: 'none',
        centerContent: false,
        footer: false,
    });
    usePageTitle(page);
    const { name, tagline } = useAppBrand();
    return (
        <div className="grid min-h-dvh lg:grid-cols-2">
            <div className="flex min-w-0 flex-col">
                <div className="flex h-[var(--header-h)] items-center justify-between px-4 md:px-6">
                    <Link to="/" className="group flex min-w-0 items-center rounded-md">
                        <BrandName />
                    </Link>
                    <ControlsSection />
                </div>
                <div className="mx-auto flex w-full max-w-sm flex-1 flex-col px-4 pb-10 pt-[max(2.5rem,16dvh)] sm:px-0">
                    <h1 className="text-4xl font-semibold leading-[1.1] tracking-[-0.045em]">{title}</h1>
                    {description && <p className="mt-3 text-muted-foreground">{description}</p>}
                    <div className="mt-8 flex flex-col gap-6">{children}</div>
                    {footer && <div className="mt-8 text-sm text-muted-foreground">{footer}</div>}
                </div>
            </div>

            <div
                aria-hidden="true"
                className="auth-stage sticky top-3 isolate m-3 ml-0 hidden h-[calc(100dvh-1.5rem)] flex-col justify-center overflow-hidden rounded-[1.75rem] lg:flex"
            >
                <PluckLine d={LINE} size={[600, 640]} strokeWidth={30} className="w-full" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-baseline justify-between gap-6 p-8 text-white">
                    <span className="font-heading text-lg font-semibold tracking-[-0.03em]">{name}</span>
                    {tagline && <span className="text-sm text-white/75">{tagline}</span>}
                </div>
            </div>
        </div>
    );
}
