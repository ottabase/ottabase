/**
 * /admin/infrastructure/ai: can an AI call be made, on whose key, and what is left to set. A read-only view of what is
 * deployed: settings are changed in `ottabase.config.ts` or the environment, and no secret's value is ever sent here.
 * A workspace's own keys are pasted at /admin/growth/ai-providers.
 */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import type { AiConfigSnapshot } from '@/ottabase/ai-config-types';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    cn,
    CopyButton,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    EnvName,
    PageHeader,
    PageSection,
    SetupStep,
    SetupSteps,
    SkeletonRows,
    StatusChip,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    useClipboard,
    Verdict,
} from '@ottabase/ui';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { Link } from '@tanstack/react-router';
import { Check, Copy, SquareArrowOutUpRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { aiReadiness, whoPays, type AiStep } from './ai-readiness';

export function AdminAiPage() {
    const { copy, copied } = useClipboard();
    const { data, isLoading, isFetching, error, refetch } = useApiQuery<AiConfigSnapshot>({
        entity: 'ai-config',
        queryKey: ['admin', 'snapshot'],
        endpoint: '/api/admin/ai/config',
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="AI gateway"
                description="Whether an AI call can be made, on whose key, and what is left to set."
                actions={
                    <>
                        <Button
                            variant="ghost"
                            disabled={!data}
                            onClick={() => data && void copy(JSON.stringify(data, null, 2))}
                        >
                            {copied ? <Check className="draw-in" /> : <Copy className="draw-line" />}
                            {copied ? 'Copied' : 'Copy as JSON'}
                        </Button>
                        <Button variant="outline" asChild>
                            <Link to="/admin/growth/ai-providers">Workspace keys</Link>
                        </Button>
                    </>
                }
            />
            {isLoading ? (
                <SkeletonRows label="Reading the AI settings" rows={5} />
            ) : error || !data ? (
                <ApiErrorDisplay
                    what="The AI settings"
                    error={error ?? new Error('The settings did not arrive')}
                    onRetry={() => void refetch?.()}
                />
            ) : (
                <Snapshot data={data} checking={isFetching} onCheck={() => void refetch()} />
            )}
        </div>
    );
}

function Snapshot({ data, checking, onCheck }: { data: AiConfigSnapshot; checking: boolean; onCheck: () => void }) {
    const { verdict, tone, theirs, yours, notes } = aiReadiness(data);
    const { gateway, dials, platform, keyring, rateLimit } = data;
    const [allSecrets, setAllSecrets] = useState(false);
    // The ones in use or required; the rest are for providers this app may never have
    const secrets = data.secrets.filter((secret) => allSecrets || secret.present || secret.role === 'required');
    const hidden = data.secrets.length - secrets.length;

    return (
        <>
            <Verdict
                title={data.configurationError ? 'The key secret cannot be used' : verdict}
                tone={tone}
                description={
                    (data.configurationError || data.spend.warning || notes.length > 0) && (
                        <ul className="flex flex-col gap-1">
                            {[data.configurationError, data.spend.warning, ...notes].filter(Boolean).map((note) => (
                                <li key={note}>{note}</li>
                            ))}
                        </ul>
                    )
                }
            />

            {theirs && !theirs.ready && (
                <SetupSteps
                    className="border-t pt-8"
                    title="On people's own keys"
                    description="They paste a key in their workspace and pay their provider."
                    onCheck={onCheck}
                    checking={checking}
                >
                    {theirs.steps.map((step) => (
                        <Step key={step.title} step={step} />
                    ))}
                </SetupSteps>
            )}
            {!yours.ready && (
                <SetupSteps
                    className="border-t pt-8"
                    title="On a key you pay for"
                    description={
                        !theirs
                            ? 'This app does not take keys from people, so this is the only way.'
                            : theirs.ready
                              ? 'Optional: for people without a key of their own.'
                              : 'Optional: for people without a key of their own. It needs the first list too.'
                    }
                    onCheck={theirs && !theirs.ready ? undefined : onCheck}
                    checking={checking}
                >
                    {yours.steps.map((step) => (
                        <Step key={step.title} step={step} />
                    ))}
                </SetupSteps>
            )}

            <PageSection
                split
                title="The gateway"
                description="Every call passes through it, whoever pays. That is where the logs, the cache and the costs are."
            >
                <div className="flex flex-col gap-5">
                    <Rows
                        rows={[
                            ['Transport', data.transport.name, true],
                            ['Name', gateway.name, true],
                            ...(gateway.source
                                ? ([
                                      ['Named in', gateway.source === 'env' ? 'The environment' : 'ottabase.config.ts'],
                                  ] as Row[])
                                : []),
                            ['Account', gateway.accountId, true],
                            ...(gateway.proxyUrl ? ([['Address', gateway.proxyUrl, true]] as Row[]) : []),
                            ['Gateway token', gateway.tokenPresent && 'Set'],
                            ['Workers AI token', gateway.apiTokenPresent && 'Set'],
                        ]}
                    />
                    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                        {gateway.dashboardUrl && <Out href={gateway.dashboardUrl}>Open it in Cloudflare</Out>}
                        <Out href={data.transport.getStartedUrl}>Create a gateway</Out>
                        <Out href={data.transport.docsUrl}>Gateway docs</Out>
                    </div>
                </div>
            </PageSection>

            <PageSection
                split
                title="Whose key, and how much"
                description="Fixed at deploy, in ottabase.config.ts. Changing the mode or the order moves people to a different key without telling them."
            >
                <Rows
                    rows={[
                        ['Mode', dials.mode, true],
                        ['Order of keys', dials.strategy, true],
                        ['Keys per app', dials.appScope, true],
                        ["People's own keys", dials.byokEnabled ? 'Taken' : 'Not taken'],
                        ['Keys for an organization', dials.allowOrgCredentials ? 'Allowed' : 'Not allowed'],
                        [
                            'Key secret',
                            keyring.present &&
                                `${keyring.currentKeyId}, one of ${keyring.keyIds.length}, from ${keyring.source}`,
                        ],
                        ['Your provider', platform.provider, true],
                        ['Your model', platform.model, true],
                        ...(platform.billing
                            ? ([
                                  [
                                      'Paid by',
                                      platform.billing === 'unified'
                                          ? 'Cloudflare, on one bill'
                                          : 'A key from the provider',
                                  ],
                              ] as Row[])
                            : []),
                        [
                            'Calls a minute',
                            `${rateLimit.perUser} a person, ${rateLimit.perOrganization} an organization, ${rateLimit.perApp} the app`,
                        ],
                        ['Limits kept in', data.spend.kvBound ? 'OBCF_KV' : 'Nothing: OBCF_KV is not bound'],
                        ['Workers AI binding', data.bindings.workersAi ? 'Bound' : 'Not bound'],
                        ['Azure', platform.azure.configured ? 'Set up' : 'Not set up, so nobody is offered it'],
                    ]}
                />
            </PageSection>

            <PageSection
                title="Tasks"
                description="What the app asks a model to do. Code names the task; the key, the model and the limit are decided here."
            >
                <div className="overflow-hidden rounded-xl border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Task</TableHead>
                                <TableHead className="max-lg:hidden">Runs on</TableHead>
                                <TableHead className="max-lg:hidden">Model</TableHead>
                                <TableHead className="text-right">Answer</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.tasks.map((task) => (
                                <TableRow key={task.key}>
                                    <TableCell className="whitespace-normal py-3">
                                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <span className="font-medium">{task.label}</span>
                                            {task.requiredCapabilities.map((capability) => (
                                                <Tag key={capability}>needs {capability}</Tag>
                                            ))}
                                        </span>
                                        <code className="font-mono text-xs text-muted-foreground">{task.key}</code>
                                        {task.platformRouteGaps.length > 0 && (
                                            <span className="block text-[0.8125rem] text-warning-text">
                                                The platform route cannot carry {task.platformRouteGaps.join(', ')}, so
                                                it runs on people's own keys only.
                                            </span>
                                        )}
                                    </TableCell>
                                    <TableCell className="whitespace-normal max-lg:hidden">{whoPays(task)}</TableCell>
                                    <TableCell className="max-lg:hidden">
                                        {task.defaultModel ? (
                                            <code className="font-mono text-[0.8125rem]">{task.defaultModel}</code>
                                        ) : (
                                            <span className="text-muted-foreground">The key's own choice</span>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums text-muted-foreground">
                                        {task.maxTokens ? `${task.maxTokens.toLocaleString()} max tokens` : ''}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            </PageSection>

            <PageSection
                title="Providers"
                description="Who a person can bring a key from, and the secret that holds yours."
            >
                <ul className="grid gap-x-10 sm:grid-cols-2">
                    {data.providers.map((provider) => {
                        const offered = provider.tenantSelectable && provider.wireVerified && !provider.unservable;
                        return (
                            <li
                                key={provider.id}
                                className="flex items-center justify-between gap-4 border-b py-3 text-sm"
                            >
                                <span className="flex min-w-0 flex-col">
                                    <span className="flex items-center gap-1.5 font-medium">
                                        {provider.displayName}
                                        {provider.gatewayDocs && (
                                            <a
                                                href={sanitizeUrl(provider.gatewayDocs)}
                                                target="_blank"
                                                rel="noreferrer"
                                                aria-label={`${provider.displayName} gateway docs`}
                                                className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition duration-fast ease-theme hover:text-foreground"
                                            >
                                                <SquareArrowOutUpRight className="draw-line size-3.5" />
                                            </a>
                                        )}
                                    </span>
                                    <span className="truncate font-mono text-xs text-muted-foreground">
                                        {provider.requiresKey ? provider.keyEnv : 'Needs no key'}
                                    </span>
                                </span>
                                {offered ? (
                                    <span className="flex shrink-0 items-center gap-1.5 text-sm">
                                        <Check className="draw-line size-4 text-primary" />
                                        Offered
                                    </span>
                                ) : (
                                    <span className="shrink-0 text-sm text-muted-foreground">
                                        {provider.unservable
                                            ? 'Not set up here'
                                            : provider.wireVerified
                                              ? 'Yours only'
                                              : 'Not supported yet'}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </PageSection>

            <PageSection
                title="Secrets and variables"
                description="Only whether each is there. In production store one with pnpm wrangler secret put; on your machine, in .dev.vars."
            >
                <ul className="flex flex-col divide-y rounded-xl border">
                    {secrets.map((secret) => (
                        <li key={secret.key} className="flex items-start justify-between gap-6 px-4 py-3 text-sm">
                            <span className="flex min-w-0 flex-col items-start gap-1">
                                <EnvName>{secret.key}</EnvName>
                                <span className="text-pretty text-[0.8125rem] leading-relaxed text-muted-foreground">
                                    {secret.note}
                                </span>
                            </span>
                            {secret.role === 'required' && !secret.present ? (
                                <StatusChip tone="amber" className="shrink-0">
                                    Required
                                </StatusChip>
                            ) : (
                                <span className={cn('shrink-0', !secret.present && 'text-muted-foreground')}>
                                    {secret.present ? 'Set' : 'Not set'}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
                {(hidden > 0 || allSecrets) && (
                    <Button variant="ghost" className="mt-2" onClick={() => setAllSecrets((value) => !value)}>
                        {allSecrets ? 'Show only what matters now' : `Show ${hidden} optional ones`}
                    </Button>
                )}
            </PageSection>
        </>
    );
}

/** One thing to set, with the line that sets it. Done, only its name is left. */
function Step({ step }: { step: AiStep }) {
    const command = step.set.kind === 'secret' ? `pnpm wrangler secret put ${step.set.name}` : step.set.name;
    return (
        <SetupStep title={step.title} done={step.done}>
            {!step.done && (
                <div className="flex flex-col gap-2.5 text-sm">
                    <p className="max-w-[62ch] text-pretty leading-relaxed text-muted-foreground">{step.why}</p>
                    <span
                        data-brand-scope="terminal"
                        className="flex w-fit max-w-full items-center gap-1 rounded-lg border bg-background py-0.5 pl-3 pr-1 font-mono text-[0.8125rem] text-foreground"
                    >
                        <span className="min-w-0 truncate">{command}</span>
                        <CopyButton value={command} label={step.set.name} />
                    </span>
                    {step.set.or && (
                        <span className="text-[0.8125rem] text-muted-foreground">
                            or <code className="break-words font-mono text-xs">{step.set.or}</code>
                        </span>
                    )}
                </div>
            )}
        </SetupStep>
    );
}

/** An empty value says so instead of leaving a gap; true marks one a person would copy. */
type Row = [label: string, value: ReactNode, code?: boolean];

function Rows({ rows }: { rows: Row[] }) {
    return (
        <DataList>
            {rows.map(([label, value, code]) => (
                <DataListItem key={label}>
                    <DataListLabel className="min-w-40">{label}</DataListLabel>
                    <DataListValue
                        className={cn(value ? code && 'break-all font-mono text-[0.8125rem]' : 'text-muted-foreground')}
                    >
                        {value || 'Not set'}
                    </DataListValue>
                </DataListItem>
            ))}
        </DataList>
    );
}

function Out({ href, children }: { href: string; children: ReactNode }) {
    return (
        <a
            href={sanitizeUrl(href)}
            target="_blank"
            rel="noreferrer"
            className="link-line inline-flex min-h-8 items-center gap-1.5 font-medium"
        >
            {children}
            <SquareArrowOutUpRight className="draw-line size-3.5" aria-hidden="true" />
        </a>
    );
}
