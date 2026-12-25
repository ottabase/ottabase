'use client';

// ============================================================
// @ottabase/premium/react: the drop-in admin surface
// ============================================================
// One component gives an app the whole operator story: what is installed, what state
// each package is in, what it opens, and where to paste a license. Hosts that want their
// own layout can build it from the hooks instead; nothing here is privileged.
// ============================================================

import {
    Button,
    ConfirmDialog,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    EnvName,
    Field,
    FieldError,
    FieldLabel,
    Input,
    LoadFailed,
    SkeletonRows,
    Status,
    Tag,
    cn,
} from '@ottabase/ui';
import { formatShortDate } from '@ottabase/utils/timezone';
import { Check, ExternalLink, PackageOpen, RefreshCw } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { PremiumPackageStatus } from '../types';
import { usePremiumLicense, usePremiumPackages } from './hooks';
import { explainPremiumReason } from './PremiumGate';

/** Every failure is shown where it happened, so the app's global notice stays quiet. */
const SAID_HERE = { meta: { errorPresentation: 'local' } };

const envKey = (prefix: string, key: string) => `${prefix}_${key.toUpperCase().replace(/-/g, '_')}`;

/** What the state means for the app today, in a sentence or two. The pill beside the name has the word for it. */
function whatItMeans(status: PremiumPackageStatus): string {
    const until = status.expiresAt ? formatShortDate(status.expiresAt) : null;
    const plan = status.plan ? `On the ${status.plan} plan` : 'Licensed';
    const holder = status.licensee ? ` for ${status.licensee}` : '';
    switch (status.state) {
        case 'active':
            if (!status.requiresLicense) return 'Free to use. It asks for no license.';
            return `${plan}${holder}, ${until ? `until ${until}` : 'with no end date'}.`;
        case 'grace':
            return `The license${holder} ran out${until ? ` on ${until}` : ''}. Everything still works for a few days, which is the time to renew.`;
        case 'expired':
            return `The license${holder} ran out${until ? ` on ${until}` : ''}. The paid part is closed; what is free in it still works.`;
        case 'disabled':
            return 'Switched off for this deployment. Nothing of it runs, with or without a license.';
        case 'invalid':
            return `${explainPremiumReason(status.reason)} The paid part is closed until there is a good one.`;
        default:
            return 'No license yet. The paid part is closed; what is free in it works.';
    }
}

function PackageRow({ status }: { status: PremiumPackageStatus }) {
    const limits = Object.entries(status.limits);
    const opens = status.features.length > 0 || limits.length > 0;
    return (
        <li className="grid gap-x-12 gap-y-6 py-8 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    <h3 className="font-heading text-lg font-semibold tracking-[-0.025em]">{status.name}</h3>
                    <Tag mono>{status.version}</Tag>
                    {/* The one status map: a license state is the same pill on every surface. */}
                    <Status domain="license" value={status.state} withIcon />
                </div>
                {status.description && (
                    <p className="max-w-[56ch] text-pretty text-sm leading-relaxed text-foreground">
                        {status.description}
                    </p>
                )}
                {opens && (
                    <ul aria-label="What is open" className="flex flex-col gap-1.5 text-sm">
                        {status.features.map((feature) => (
                            <li key={feature} className="flex items-center gap-2">
                                <Check aria-hidden="true" className="size-4 shrink-0 text-success-text" />
                                <span className="font-mono text-[0.8125rem]">{feature}</span>
                            </li>
                        ))}
                        {limits.map(([key, value]) => (
                            <li key={key} className="flex items-center gap-2">
                                <Check aria-hidden="true" className="size-4 shrink-0 text-success-text" />
                                <span>
                                    <span className="font-mono text-[0.8125rem]">{key}</span>
                                    <span className="text-muted-foreground">
                                        , {value < 0 ? 'no limit' : `up to ${value.toLocaleString()}`}
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                {(status.purchaseUrl || status.docsUrl) && (
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                        {status.docsUrl && <Outside href={status.docsUrl}>Documentation</Outside>}
                        {status.purchaseUrl && <Outside href={status.purchaseUrl}>Plans and prices</Outside>}
                    </div>
                )}
            </div>
            <div className="flex min-w-0 flex-col gap-4">
                <p className="max-w-[56ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                    {whatItMeans(status)}
                    {status.installedAt ? ` Installed ${formatShortDate(status.installedAt)}.` : ''}
                </p>
                {status.state === 'disabled' ? (
                    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        Switched with <EnvName>{envKey('PREMIUM_PKG', status.key)}</EnvName>
                    </p>
                ) : (
                    status.requiresLicense && <License status={status} />
                )}
            </div>
        </li>
    );
}

function Outside({ href, children }: { href: string; children: string }) {
    return (
        <a
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className="link-line inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
        >
            {children}
            <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
    );
}

/** Where the license comes from, and the one way to change it from here. */
function License({ status }: { status: PremiumPackageStatus }) {
    const id = useId();
    const { activate, remove } = usePremiumLicense(SAID_HERE);
    const [value, setValue] = useState('');
    const [replacing, setReplacing] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    // An env-supplied license is deploy-pinned: showing an editable field for it would
    // promise a change the server deliberately ignores.
    if (status.licenseSource === 'env') {
        return (
            <p className="flex max-w-[56ch] flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-muted-foreground">
                <EnvName>{envKey('PREMIUM_LICENSE', status.key)}</EnvName>
                The key comes from the environment, which outranks one pasted here. Change it where you keep secrets.
            </p>
        );
    }

    const saved = status.licenseSource === 'store';

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!value.trim() || activate.isPending) return;
        setProblem(null);
        try {
            const next = await activate.mutateAsync({ key: status.key, license: value.trim() });
            if (!next?.enabled) {
                setProblem(
                    'That key does not open this package. Check that it was made for this package and this app.',
                );
                return;
            }
            setValue('');
            setReplacing(false);
        } catch (cause) {
            setProblem(cause instanceof Error ? cause.message : 'The key was not saved. Try again in a moment.');
        }
    };

    const drop = async () => {
        setProblem(null);
        try {
            await remove.mutateAsync(status.key);
        } catch (cause) {
            setProblem(cause instanceof Error ? cause.message : 'The key was not removed. Try again in a moment.');
        }
    };

    return (
        <>
            {saved && !replacing ? (
                <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => setReplacing(true)}>
                            Replace the key
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setRemoving(true)} loading={remove.isPending}>
                            Remove it
                        </Button>
                    </div>
                    {problem && <FieldError>{problem}</FieldError>}
                </div>
            ) : (
                <form onSubmit={submit} noValidate>
                    <Field data-invalid={!!problem || undefined}>
                        <FieldLabel htmlFor={id}>
                            License key<span className="sr-only"> for {status.name}</span>
                        </FieldLabel>
                        <div className="flex flex-col gap-2 sm:flex-row">
                            <Input
                                id={id}
                                autoFocus={replacing}
                                value={value}
                                onChange={(event) => {
                                    setValue(event.target.value);
                                    setProblem(null);
                                }}
                                placeholder="otta_premium_v1.…"
                                className="font-mono text-[0.8125rem]"
                                autoComplete="off"
                                spellCheck={false}
                                aria-invalid={!!problem || undefined}
                            />
                            <div className="flex shrink-0 gap-2">
                                <Button type="submit" loading={activate.isPending} disabled={!value.trim()}>
                                    Activate
                                </Button>
                                {replacing && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        disabled={activate.isPending}
                                        onClick={() => {
                                            setReplacing(false);
                                            setValue('');
                                            setProblem(null);
                                        }}
                                    >
                                        Cancel
                                    </Button>
                                )}
                            </div>
                        </div>
                        {problem && <FieldError>{problem}</FieldError>}
                    </Field>
                </form>
            )}
            <ConfirmDialog
                open={removing}
                onOpenChange={setRemoving}
                tone="destructive"
                title={`Remove the license for ${status.name}?`}
                description="Its paid part closes for everyone at once. The key is not kept here, so have a copy if you want to put it back."
                cancelLabel="Cancel"
                confirmLabel="Remove license"
                onConfirm={() => void drop()}
            />
        </>
    );
}

export interface PremiumPackagesManagerProps {
    /** Copy shown when no Premium Packages are registered. */
    emptyMessage?: string;
    className?: string;
}

/**
 * The operator's view of every registered Premium Package.
 *
 * Renders an explicit empty state rather than nothing: "no premium packages installed"
 * is the correct and common answer for a stock Ottabase app, and a blank panel reads as
 * a bug.
 */
export function PremiumPackagesManager({ emptyMessage, className }: PremiumPackagesManagerProps) {
    const { data, isLoading, error, refetch } = usePremiumPackages(SAID_HERE);
    const { refresh } = usePremiumLicense(SAID_HERE);

    if (isLoading) return <SkeletonRows label="Loading premium packages" rows={2} />;

    if (error) {
        return <LoadFailed what="The packages" reason={error.message} onRetry={() => void refetch()} />;
    }

    if (!data || data.length === 0) {
        return (
            <Empty>
                <EmptyIcon>
                    <PackageOpen />
                </EmptyIcon>
                <EmptyTitle>None installed</EmptyTitle>
                <EmptyDescription>
                    {emptyMessage ??
                        'Nothing in this app needs a license. A paid add-on shows up here once it is listed in ottabase/packages.ts.'}
                </EmptyDescription>
            </Empty>
        );
    }

    return (
        <section aria-label="Installed" className={cn('flex flex-col gap-6', className)}>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                <span>
                    <span className="font-medium tabular-nums text-foreground">{data.length}</span> installed
                    {refresh.error && <span className="text-destructive-text">. {refresh.error.message}</span>}
                </span>
                <Button variant="ghost" size="sm" onClick={() => refresh.mutate()} loading={refresh.isPending}>
                    <RefreshCw className="draw-line" />
                    Re-check licenses
                </Button>
            </div>
            <ul className="divide-y border-t pt-8">
                {data.map((status) => (
                    <PackageRow key={status.key} status={status} />
                ))}
            </ul>
        </section>
    );
}
