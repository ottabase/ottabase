import { BrandName } from '@/components/BrandName';
import { useAppBrand } from '@/hooks/useAppBrand';
import { useSession } from '@/lib/auth';
import { useBrand } from '@ottabase/brand-engine-react';
import type { ResolvedMenuSlotData } from '@ottabase/ottamenu/render';
import { MenuSlotRenderer } from '@ottabase/ottamenu/render';
import { Link, useLocation } from '@tanstack/react-router';
import { memo } from 'react';
import { getNavLinks } from './layout.constants';

/** What a visitor looks for at the foot of a page and nowhere else. */
const FINE_PRINT: { to: string; label: string }[] = [
    { to: '/legal/terms', label: 'Terms' }, // otta:only legal
    { to: '/legal/privacy', label: 'Privacy' }, // otta:only legal
    { to: 'https://github.com/ottabase/ottabase', label: 'GitHub' }, // otta:only demo
];

const LINK = 'link-line w-fit py-1 text-subtle-foreground hover:text-foreground';

/** The rule above the footer: a hairline with one small loop in it, the mark's own gesture said quietly. */
function FootRule() {
    return (
        <div aria-hidden="true" className="flex items-end text-input">
            <span className="h-px flex-1 bg-[linear-gradient(90deg,hsl(var(--border)),currentColor)]" />
            <svg viewBox="0 0 48 23" className="-mx-px h-[23px] w-12 shrink-0" fill="none" stroke="currentColor">
                <path d="M0 22.5h13c13 0 21-5.5 21-12.8C34 4.4 29.6 .8 24 .8S14 4.4 14 9.7c0 7.3 8 12.8 21 12.8h13" />
            </svg>
            <span className="h-px flex-1 bg-[linear-gradient(270deg,hsl(var(--border)),currentColor)]" />
        </div>
    );
}

/**
 * `containerClass` is the page's own width and side padding, so the footer starts on the page's left edge. The room under
 * the last line is where `BackToTop` rests, so it never lies on a link.
 */
export const BrandFooter = memo(function BrandFooter({ containerClass }: { containerClass: string }) {
    const { isAuthenticated } = useSession();
    const location = useLocation();
    const { config } = useBrand();
    const { name, tagline, showBuiltWith } = useAppBrand();

    const defaultFooter = (
        <div
            className={`mx-auto flex flex-col gap-x-12 gap-y-8 pb-20 pt-8 sm:flex-row sm:items-start sm:justify-between ${containerClass}`}
        >
            <div className="flex flex-col gap-2">
                <Link to="/" className="group flex w-fit max-w-full rounded-md">
                    <BrandName markClassName="size-5" />
                </Link>
                {tagline && <span className="text-sm text-muted-foreground">{tagline}</span>}
                <span className="text-sm text-muted-foreground">
                    <span className="tabular-nums">{new Date().getFullYear()}</span>
                    {showBuiltWith ? ', built with Ottabase' : ` ${name}`}
                </span>
            </div>
            <nav aria-label="Footer" className="flex gap-x-14 text-sm sm:gap-x-20">
                <ul className="flex flex-col gap-0.5">
                    {getNavLinks()
                        .filter((link) => link.to !== '/')
                        .map((link) => (
                            <li key={link.to} className="flex">
                                <Link to={link.to} activeOptions={{ exact: true }} className={LINK}>
                                    {link.label}
                                </Link>
                            </li>
                        ))}
                </ul>
                {FINE_PRINT.length > 0 && (
                    <ul className="flex flex-col gap-0.5">
                        {FINE_PRINT.map(({ to, label }) => (
                            <li key={to} className="flex">
                                {to.startsWith('/') ? (
                                    <Link to={to as never} className={LINK}>
                                        {label}
                                    </Link>
                                ) : (
                                    <a href={to} target="_blank" rel="noopener noreferrer" className={LINK}>
                                        {label}
                                    </a>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </nav>
        </div>
    );

    const footerNav = config?.menuSlots ? (
        <MenuSlotRenderer
            slot="footer-nav"
            menuSlots={config.menuSlots as Record<string, ResolvedMenuSlotData[]> | undefined}
            options={{ isAuthenticated: !!isAuthenticated, pathname: location.pathname }}
            fallback={defaultFooter}
            className={`mx-auto pb-20 pt-8 ${containerClass}`}
        />
    ) : (
        defaultFooter
    );

    return (
        <footer data-slot="footer" className="mt-auto overflow-x-clip pt-10">
            <FootRule />
            {footerNav}
        </footer>
    );
});
