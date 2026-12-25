import type { AiConfigSnapshot } from '@/ottabase/ai-config-types';

/** One thing to set before a call can be made: what it is, and where it goes. */
export interface AiStep {
    title: string;
    done: boolean;
    /** What this makes possible, or why it is needed. */
    why: string;
    /** A secret is stored with wrangler; a setting is a line in the app's config or its variables. */
    set: { kind: 'secret' | 'setting'; name: string; or?: string };
}

export interface AiRoute {
    ready: boolean;
    steps: AiStep[];
}

export interface AiReadiness {
    verdict: string;
    /** Loud when a call cannot be made, and when one can be made with no limit on what it costs. */
    tone: 'plain' | 'warn' | 'bad';
    /** Calls made on a key a person or an organization brought. Null when the app does not take their keys. */
    theirs: AiRoute | null;
    /** Calls the operator pays for. */
    yours: AiRoute;
    /** What the server says beyond "set this": those lines are the steps, told once. */
    notes: string[];
}

/** The config snapshot as two short lists, in the order they are done, from its fields and not from its sentences. */
export function aiReadiness(data: AiConfigSnapshot): AiReadiness {
    const { gateway, platform, dials } = data;
    const unified = platform.billing === 'unified';
    const dynamic = platform.model?.startsWith('dynamic/') ?? false;

    const shared: AiStep[] = [
        ...(data.packageEnabled
            ? []
            : [
                  {
                      title: 'Add the AI package',
                      done: false,
                      why: 'Without it the app has no AI at all.',
                      set: { kind: 'setting' as const, name: 'ottabase/packages.ts' },
                  },
              ]),
        ...(dials.byokEnabled
            ? [
                  {
                      title: 'Lock the keys people paste',
                      done: data.keyring.present,
                      why: 'They are encrypted with a secret of yours before they are stored. Nothing runs until it is there.',
                      set: { kind: 'secret' as const, name: 'AI_CREDENTIAL_SECRET', or: 'AI_CREDENTIAL_KEYRING' },
                  },
              ]
            : []),
        {
            title: 'Name your Cloudflare account',
            done: Boolean(gateway.accountId),
            why: 'Every call goes through an AI Gateway in this account.',
            set: { kind: 'setting', name: 'CLOUDFLARE_ACCOUNT_ID' },
        },
        {
            title: 'Name the gateway',
            done: Boolean(gateway.name),
            why: 'Create one under AI, AI Gateway in Cloudflare. Its logs, cache and costs are per gateway.',
            set: { kind: 'setting', name: 'CFAI_GATEWAY_NAME', or: 'features.ottaai.gateway' },
        },
    ];
    const token: AiStep = {
        title: 'Store the token of the gateway',
        done: gateway.tokenPresent,
        why: 'The gateway only answers calls that carry it.',
        set: { kind: 'secret', name: 'CFAI_GATEWAY_TOKEN' },
    };

    const theirs = dials.byokEnabled ? [...shared, token] : null;
    const yours: AiStep[] = [
        // With their keys on, the shared steps are in that list already
        ...(theirs ? [] : [...shared, ...(unified ? [] : [token])]),
        {
            title: 'Choose a provider',
            done: Boolean(platform.provider) || dynamic,
            why: 'Who answers when someone has no key of their own.',
            set: { kind: 'setting', name: 'features.ottaai.platformProvider' },
        },
        {
            title: 'Choose a model',
            done: Boolean(platform.model) || data.tasks.every((task) => task.defaultModel),
            why: 'Used by every task that does not name its own.',
            set: { kind: 'setting', name: 'features.ottaai.platformModel' },
        },
        unified
            ? {
                  title: 'Store a Workers AI token',
                  done: gateway.apiTokenPresent,
                  why: 'Cloudflare bills the calls to your account with it.',
                  set: { kind: 'secret', name: 'CFAI_API_TOKEN' },
              }
            : {
                  title: 'Choose a way to pay',
                  done: platform.providerKeyPresent,
                  why: 'A key from that provider, or one bill from Cloudflare for all of them.',
                  set: {
                      kind: 'secret',
                      name: platform.providerKeyEnv ?? 'CFAI_OPENAI_API_KEY',
                      or: 'features.ottaai.platformBilling = "unified"',
                  },
              },
    ];

    const theirsReady = theirs?.every((step) => step.done) ?? false;
    const yoursReady = platform.routeUsable;
    return {
        verdict: !data.packageEnabled
            ? 'AI is not part of this app yet'
            : theirsReady && yoursReady
              ? "AI works, on people's own keys and on yours"
              : theirsReady
                ? 'AI works for anyone who brings a key'
                : yoursReady
                  ? 'AI works, and you pay for every call'
                  : 'No AI call can be made yet',
        tone: data.configurationError ? 'bad' : data.spend.warning || !(theirsReady || yoursReady) ? 'warn' : 'plain',
        theirs: theirs && { ready: theirsReady, steps: theirs },
        yours: { ready: yoursReady, steps: yours },
        notes: platform.missing.filter((line) => !/^(Set|Add) /.test(line)),
    };
}

/** Whose key a task runs on, in the order it is tried. */
export function whoPays(task: { gate: string; mode: string | null }): string {
    if (task.mode === 'platform') return 'Your key';
    if (task.gate === 'required' || task.mode === 'byok') return "The person's own key, or it does not run";
    return "The person's own key, then yours";
}
