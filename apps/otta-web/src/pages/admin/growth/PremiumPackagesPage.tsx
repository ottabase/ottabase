/**
 * Premium packages (admin)
 *
 * The operator's view of every paid add-on listed in `ottabase/packages.ts`:
 * what is installed, what state each license is in, and where to paste a key.
 *
 * The list is the package's drop-in `<PremiumPackagesManager />`, so any Ottabase app
 * gets the same operator story without writing one. The page around it says how to get
 * one, because a stock app has none.
 */

import { premiumRequest } from '@/lib/premium';
import { PremiumPackagesManager, PremiumProvider } from '@ottabase/premium/react';
import { Button, EnvName, PageHeader, PageSection } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { ExternalLink } from 'lucide-react';

const LIST_IT = `// ottabase/packages.ts
import { createReportsPackage } from '@acme/reports';
import { resolvePackageCaller } from './packages/caller';

const reportsPackage = createReportsPackage({
    resolveCaller: resolvePackageCaller,
});`;

export function PremiumPackagesPage() {
    return (
        <PremiumProvider basePath="/api/premium" request={premiumRequest}>
            <div className="flex flex-col gap-8">
                <PageHeader
                    title="Premium packages"
                    description="Paid add-ons in this app, and whether each license is good. The check runs right here: no key leaves this deployment."
                />

                <PremiumPackagesManager />

                <PageSection
                    split
                    title="Add one"
                    description="A premium package is an ordinary package with a license in front of it."
                >
                    <ol className="flex flex-col gap-6 text-sm leading-relaxed [&>li]:flex [&>li]:flex-col [&>li]:gap-3">
                        <li>
                            <p>
                                <span className="font-medium">List it</span>
                                <span className="text-muted-foreground">
                                    {' '}
                                    next to the free ones, and in the client list too.
                                </span>
                            </p>
                            <CodeBlock code={LIST_IT} language="ts" />
                        </li>
                        <li>
                            <p>
                                <span className="font-medium">Make its tables</span>
                                <span className="text-muted-foreground">, if it has any: run the migrations once.</span>
                            </p>
                        </li>
                        <li>
                            <p>
                                <span className="font-medium">Paste its license</span>
                                <span className="text-muted-foreground">
                                    {' '}
                                    on this page. It is listed above by then.
                                </span>
                            </p>
                        </li>
                    </ol>
                </PageSection>

                <PageSection split title="Where a license can live" description="The first of these that has one wins.">
                    <ol className="divide-y border-y text-sm">
                        <Place name={<EnvName>PREMIUM_LICENSE_REPORTS</EnvName>}>One package, named in capitals.</Place>
                        <Place name={<EnvName>PREMIUM_LICENSES</EnvName>}>
                            Several at once, as JSON: a key for each package.
                        </Place>
                        <Place name={<span className="font-medium">This page</span>}>
                            To try or renew one without a deploy.
                        </Place>
                    </ol>
                </PageSection>

                <PageSection
                    split
                    title="Ottabase Pro"
                    description="Billing, a support inbox, error tracking and more, from the makers of Ottabase."
                >
                    <div className="flex flex-col items-start gap-4 text-sm leading-relaxed text-muted-foreground">
                        <p className="max-w-[62ch]">
                            Pro is sold as source, not by license: you copy it into your repository and own the code. It
                            has no key, so it is never listed on this page.
                        </p>
                        <Button variant="outline" size="sm" asChild>
                            <a href="https://ottabase.com/pro" target="_blank" rel="noreferrer noopener">
                                <ExternalLink className="draw-line" />
                                See what is in it
                            </a>
                        </Button>
                    </div>
                </PageSection>
            </div>
        </PremiumProvider>
    );
}

function Place({ name, children }: { name: React.ReactNode; children: string }) {
    return (
        <li className="grid gap-x-6 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-center">
            <span className="min-w-0">{name}</span>
            <span className="text-muted-foreground">{children}</span>
        </li>
    );
}
