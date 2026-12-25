/**
 * AI Providers (admin)
 *
 * Two surfaces, deliberately separate:
 *
 *  1. CONNECT: the package's drop-in settings component, with the organization scope
 *     enabled. Saving an org key needs the `ai:manage` permission (owner/admin hold it);
 *     the server enforces that, this page only offers the affordance.
 *
 *  2. WHICH KEY ANSWERS: `explainResolution` per task. This is the honest answer to
 *     the asymmetry the design makes explicit: an RLS filter is single-dimension and
 *     cannot express `org = X OR user = Y`, so under a mixed strategy A USER CAN BE
 *     RUNNING ON A KEY THEY CANNOT SEE IN THE LIST ABOVE. It reads the resolver, not
 *     the list, so it always tells the truth.
 */

import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { api } from '@/lib/api';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { OTTAAI_CONFIG } from '@/ottabase/config';
import type { CandidateExplanation, ResolutionReason } from '@ottabase/ottaai';
import {
    AiProviderSettings,
    AiProvisioningProvider,
    describeKey,
    explainReason,
    explainVerdict,
    useAiProviders,
    useAiStatus,
} from '@ottabase/ottaai/react';
import {
    Alert,
    AlertDescription,
    Button,
    cn,
    PageHeader,
    PageSection,
    SetupStep,
    SetupSteps,
    Skeleton,
    ToggleGroup,
    ToggleGroupItem,
    Verdict,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Check, RefreshCw } from 'lucide-react';
import { useState } from 'react';

const BASE = '/api/ai';

interface ExplainResponse {
    resolution: {
        source: 'byok' | 'platform' | null;
        reason: ResolutionReason;
        tenantReason: ResolutionReason | null;
        provider: string | null;
        model: string | null;
        credentialId: string | null;
    };
    candidates: CandidateExplanation[];
}

/** Whose key goes first, from the deployment's `strategy` and `mode`. */
const ORDER: Record<string, string> = {
    'user-then-org': "Each person's own key goes first, then the one shared by the workspace",
    'org-then-user': "The workspace's shared key goes first, then each person's own",
    user: "Each person runs on a key of their own; a workspace key isn't used",
    org: "Everyone runs on the workspace's shared key",
};
const LAST: Record<string, string> = {
    auto: ', then the model this app pays for.',
    byok: '. The app pays for nothing itself.',
    platform: '. Right now this app only uses the model it pays for.',
};
const inWords = `${ORDER[OTTAAI_CONFIG.strategy] ?? 'Bring your own provider key'}${LAST[OTTAAI_CONFIG.mode] ?? '.'}`;

export function AiProvidersPage() {
    return (
        <AiProvisioningProvider basePath={BASE} request={aiRequest}>
            <AiProviders />
        </AiProvisioningProvider>
    );
}

/** Shown on the page itself, so the global notice stays quiet. */
const SAID_HERE = { meta: { errorPresentation: 'local' } };

function AiProviders() {
    const { user } = useSession();
    const status = useAiStatus(SAID_HERE);
    const platformAdmin = isPlatformAdmin(user);
    const dormant = (status.error as { status?: number } | null)?.status === 501;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="AI providers"
                description={`Who pays for the AI in this workspace. ${inWords}`}
                actions={
                    platformAdmin &&
                    !dormant && (
                        <Button variant="outline" asChild>
                            <Link to="/admin/infrastructure/ai">AI gateway</Link>
                        </Button>
                    )
                }
            />

            {!OTTAAI_CONFIG.byokEnabled && (
                <Alert>
                    <AlertDescription>
                        Own keys are switched off for the whole app. Saved ones stay, and are not used until it is on
                        again.
                    </AlertDescription>
                </Alert>
            )}

            {dormant ? (
                <Dormant platformAdmin={platformAdmin} onRetry={() => void status.refetch()} busy={status.isFetching} />
            ) : (
                <>
                    <AiProviderSettings
                        // Opt in and let SERVER TRUTH decide. The component ANDs this with
                        // `status.orgScopeManageable`, which now carries both the operator's
                        // `allowOrgCredentials` dial and the strategy, so reading
                        // `OTTAAI_CONFIG.allowOrgCredentials` here again would be a second,
                        // independently-fetched copy of an answer the server already gave.
                        allowOrgScope
                        title="Keys"
                        description="A key of your own is used for you alone. One for everyone in this workspace spends on all their behalf, so only owners and admins can change it."
                    />
                    <WhichKey />
                </>
            )}
        </div>
    );
}

const SECRET = 'openssl rand -base64 32';
const STORE = 'pnpm wrangler secret put AI_CREDENTIAL_SECRET';

/** The feature is there, the server is not ready: nothing here can work, so nothing here pretends to. */
function Dormant({ platformAdmin, onRetry, busy }: { platformAdmin: boolean; onRetry: () => void; busy: boolean }) {
    if (!platformAdmin) {
        return (
            <Verdict
                title="This app cannot store keys yet"
                description="Whoever runs it has not finished setting up AI. Afterwards you connect a provider here."
                actions={
                    <Button variant="outline" onClick={onRetry} loading={busy}>
                        <RefreshCw className="draw-line" />
                        Check again
                    </Button>
                }
            />
        );
    }
    return (
        <SetupSteps
            title="This app cannot store keys yet"
            description="A key is locked before it is stored, and there is no secret here to lock it with."
            onCheck={onRetry}
            checking={busy}
            note={
                <>
                    On your own machine <code className="font-mono text-[0.8125rem]">pnpm env:secrets</code> does the
                    first two.
                </>
            }
        >
            <SetupStep title="Make a secret">
                <CodeBlock code={SECRET} language="bash" />
            </SetupStep>
            <SetupStep title="Store it">
                <CodeBlock code={STORE} language="bash" />
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    Paste the secret when it asks. Keep it: without it the saved keys cannot be opened again.
                </p>
            </SetupStep>
            <SetupStep title="Point the app at a gateway">
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    Every call goes through an AI Gateway in your Cloudflare account. The AI gateway page shows what is
                    set and what is not.
                </p>
                <Button variant="outline" size="sm" className="self-start" asChild>
                    <Link to="/admin/infrastructure/ai">Open AI gateway</Link>
                </Button>
            </SetupStep>
        </SetupSteps>
    );
}

/** Ask as yourself, feature by feature: the key that would answer, and why the others would not. */
function WhichKey() {
    const status = useAiStatus(SAID_HERE);
    const providers = useAiProviders(SAID_HERE);
    const taskKeys = Object.keys(status.data?.gates ?? {});
    const [task, setTask] = useState('');
    const activeTask = task || taskKeys[0] || '';

    const explain = useQuery<ExplainResponse, Error>({
        queryKey: ['ai_provider_credentials', 'explain', activeTask],
        enabled: Boolean(activeTask),
        // Through the SAME adapter as every other call: the handlers wrap their payload in
        // { data }, and the bare client returns the RAW body, so reading fields off the envelope
        // would dereference undefined and crash the page on first render. The path is whole: only calls
        // made through the provider's hooks get its base path in front.
        queryFn: () => aiRequest<ExplainResponse>(`${BASE}/explain?task=${encodeURIComponent(activeTask)}`),
        meta: { errorPresentation: 'local' },
    });

    if (!status.data || taskKeys.length === 0) return null;
    const nameOf = (id: string | null) => providers.data?.find((entry) => entry.id === id)?.displayName ?? id;
    const { resolution, candidates = [] } = explain.data ?? {};

    return (
        <PageSection
            title="Which key answers"
            description="Asked as you, right now. It can name a key that is not on the list above, because someone else looks after it."
            actions={
                <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Ask again"
                    loading={explain.isFetching}
                    onClick={() => void explain.refetch()}
                >
                    <RefreshCw className="draw-line" />
                </Button>
            }
        >
            <div className="flex flex-col gap-5">
                <ToggleGroup
                    type="single"
                    aria-label="Feature"
                    value={activeTask}
                    onValueChange={(value) => value && setTask(value)}
                    className="h-auto w-fit max-w-full flex-wrap justify-start"
                >
                    {taskKeys.map((key) => (
                        <ToggleGroupItem key={key} value={key} className="font-mono text-[0.8125rem]">
                            {key}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>

                {explain.isLoading ? (
                    <div aria-busy="true" className="flex flex-col gap-2">
                        <span className="sr-only">Asking which key answers</span>
                        <Skeleton className="h-7 w-72" />
                        <Skeleton className="h-4 w-96 max-w-full" />
                    </div>
                ) : explain.error ? (
                    <ApiErrorDisplay what="The answer" error={explain.error} onRetry={() => void explain.refetch()} />
                ) : resolution ? (
                    <>
                        <div aria-live="polite" className="flex flex-col gap-1.5">
                            <p className="font-heading text-xl font-semibold leading-snug tracking-[-0.025em]">
                                {resolution.source === 'byok'
                                    ? 'A key you brought'
                                    : resolution.source === 'platform'
                                      ? 'The model this app pays for'
                                      : 'Nothing answers'}
                                {resolution.provider && (
                                    <span className="text-muted-foreground">
                                        , {nameOf(resolution.provider)}
                                        {resolution.model ? ` ${resolution.model.replace(/^[^/]+\//, '')}` : ''}
                                    </span>
                                )}
                            </p>
                            <p className="max-w-[72ch] text-sm leading-relaxed text-muted-foreground">
                                {explainReason(
                                    resolution.source === 'byok'
                                        ? 'SELECTED'
                                        : (resolution.tenantReason ?? resolution.reason),
                                )}{' '}
                                <span className="font-mono text-xs text-subtle-foreground">
                                    {resolution.reason}
                                    {resolution.tenantReason && ` ${resolution.tenantReason}`}
                                </span>
                            </p>
                        </div>
                        {candidates.length > 0 && (
                            <ul className="divide-y overflow-hidden rounded-xl border text-sm">
                                {candidates.map((candidate) => (
                                    <li
                                        key={candidate.id}
                                        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3"
                                    >
                                        <span className="min-w-0">
                                            <span className="font-medium">
                                                {candidate.label || nameOf(candidate.provider)}
                                            </span>
                                            <span className="text-muted-foreground">
                                                , {candidate.scope === 'user' ? 'personal' : 'shared'},{' '}
                                                {describeKey(candidate)}
                                            </span>
                                        </span>
                                        <span
                                            className={cn(
                                                'flex items-center gap-1.5',
                                                candidate.selected
                                                    ? 'font-medium text-success-text'
                                                    : 'text-muted-foreground',
                                            )}
                                        >
                                            {candidate.selected && <Check aria-hidden="true" className="size-4" />}
                                            {explainVerdict(candidate.verdict, candidate.selected)}
                                            {candidate.score !== undefined && (
                                                <span
                                                    className="font-mono text-xs text-subtle-foreground"
                                                    title="How closely it fits: the highest wins"
                                                >
                                                    {candidate.score}
                                                </span>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                ) : null}
            </div>
        </PageSection>
    );
}

/**
 * The app's API client, adapted to the package's request seam.
 *
 * PASSING THE APP CLIENT MATTERS: it attaches `X-Org-Id` and `X-App-Id`, and those headers
 * are what select the tenancy scope the server resolves against. The package's bare-fetch
 * default would silently resolve in the session's DEFAULT org.
 */
const aiRequest = async <T,>(path: string, init?: { method?: string; body?: unknown }): Promise<T> => {
    // The api client returns undefined for a 204 or a non-JSON 2xx, so this must not assume
    // an envelope is present; otherwise a legitimate empty success becomes a TypeError.
    const response = await api<{ data: T } | undefined>(path, { method: init?.method ?? 'GET', body: init?.body });
    return response?.data as T;
};
