import { isPackageInstalled } from '@/ottabase/config/packages';
import {
    Button,
    cn,
    GlideMarker,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    useGlide,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { Check, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts } from '../Stage';
import { PRO_PACKAGES, PRO_URL, type ProPackage } from './proPackages';

/**
 * A tour of Ottabase Pro, one package at a time: what it is and what it holds, in words. Where the packages are installed
 * (a Pro demo), the pages a visitor can use link straight to them. The rest are consoles for whoever runs the app.
 */
export function ProDemoPage() {
    const [key, setKey] = useState(PRO_PACKAGES[0]?.key ?? '');
    const glide = useGlide<HTMLDivElement>();
    const pkg = PRO_PACKAGES.find((entry) => entry.key === key) ?? PRO_PACKAGES[0];
    if (!pkg) return null;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="The parts most products end up building twice: billing, support, status, privacy. Sold as source for this monorepo, and yours to change."
                actions={
                    <Button size="lg" asChild className="max-w-full max-sm:h-auto max-sm:whitespace-normal">
                        <a href={PRO_URL} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="draw-line" />
                            Prices and details
                        </a>
                    </Button>
                }
            />

            <section
                aria-label="The packages"
                className="grid overflow-hidden rounded-2xl border bg-card lg:grid-cols-[13rem_minmax(0,1fr)]"
            >
                <div
                    ref={glide}
                    role="group"
                    aria-label="Packages"
                    className="relative isolate flex flex-col border-r bg-background p-3 max-lg:hidden"
                >
                    <GlideMarker variant="pill" />
                    {PRO_PACKAGES.map((entry) => (
                        <button
                            key={entry.key}
                            type="button"
                            aria-pressed={entry.key === pkg.key}
                            data-glide-item=""
                            data-glide-active={entry.key === pkg.key}
                            onClick={() => setKey(entry.key)}
                            className={cn(
                                'flex h-10 items-center rounded-md px-3 text-left font-heading text-[0.9375rem] font-medium tracking-[-0.02em] transition-colors duration-fast ease-theme',
                                entry.key === pkg.key
                                    ? 'text-accent-foreground'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {entry.name}
                        </button>
                    ))}
                </div>
                <div className="border-b p-4 lg:hidden">
                    <Select value={pkg.key} onValueChange={setKey}>
                        <SelectTrigger aria-label="Package">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {PRO_PACKAGES.map((entry) => (
                                <SelectItem key={entry.key} value={entry.key}>
                                    {entry.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <PackageView key={pkg.key} pkg={pkg} />
            </section>

            <Facts
                items={[
                    {
                        title: 'One command',
                        text: (
                            <>
                                <code className="font-mono text-[0.8125rem] text-foreground">pnpm otta add pro</code>{' '}
                                lists the packages, their pages and their tables.
                            </>
                        ),
                    },
                    {
                        title: 'No license keys',
                        text: 'You get the repository and copy it into yours. There is no key to lose or to renew.',
                    },
                    {
                        title: 'Updates you can read',
                        text: (
                            <>
                                <code className="font-mono text-[0.8125rem] text-foreground">pnpm otta pro update</code>{' '}
                                brings a later release into your copy, beside what you changed.
                            </>
                        ),
                    },
                ]}
            />
        </div>
    );
}

function PackageView({ pkg }: { pkg: ProPackage }) {
    const installed = isPackageInstalled(pkg.key);
    return (
        <div aria-live="polite" className="flex min-w-0 flex-col gap-8 p-6 sm:p-10">
            <div className="flex flex-col gap-3">
                <h2 className="font-heading text-4xl font-semibold leading-none tracking-[-0.05em] sm:text-5xl">
                    {pkg.name}
                </h2>
                <p className="max-w-[40ch] text-pretty text-lg leading-snug text-muted-foreground">{pkg.summary}</p>
            </div>
            <ul className="flex max-w-xl flex-col divide-y border-y">
                {pkg.holds.map((thing, index) => (
                    <li key={thing} className="flex items-start gap-3.5 py-3.5 text-[0.9375rem] leading-6">
                        <Check
                            aria-hidden="true"
                            className="draw-in mt-1 size-4 shrink-0 text-primary"
                            style={{ animationDelay: `${index * 90}ms` }}
                        />
                        {thing}
                    </li>
                ))}
            </ul>
            <div className="mt-auto flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
                {pkg.tryIt && installed
                    ? pkg.tryIt.map((link) => (
                          <Button key={link.path} asChild variant="outline" size="sm">
                              <Link to={link.path}>{link.label}</Link>
                          </Button>
                      ))
                    : pkg.tryIt
                      ? `People find it at ${pkg.tryIt.map((link) => link.path).join(' and ')}.`
                      : 'It lives in the admin, for whoever runs the app.'}
            </div>
        </div>
    );
}
