import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@ottabase/ottaorm/client', () => ({
    useApiQuery: () => ({
        data: {
            packageEnabled: true,
            configured: true,
            byokConfigured: true,
            configurationError: null,
            transport: {
                name: 'cloudflare-ai-gateway',
                docsUrl: 'https://developers.cloudflare.com/ai-gateway/',
                getStartedUrl: 'https://developers.cloudflare.com/ai-gateway/get-started/',
            },
            gateway: {
                accountId: 'acct-1',
                name: 'production',
                tokenPresent: true,
                apiTokenPresent: false,
                source: 'env',
                proxyUrl: 'https://gateway.ai.cloudflare.com/v1/acct-1/production',
                dashboardUrl: 'https://dash.cloudflare.com/acct-1/ai/ai-gateway',
                docsUrl: 'https://developers.cloudflare.com/ai-gateway/',
            },
            dials: {
                mode: 'auto',
                strategy: 'user-then-org',
                appScope: 'strict',
                byokEnabled: true,
                allowOrgCredentials: true,
            },
            platform: {
                provider: 'openai',
                model: 'gpt-4o-mini',
                providerKeyPresent: true,
                providerKeyEnv: 'CFAI_OPENAI_API_KEY',
                billing: 'provider-key',
                routeUsable: true,
                missing: [],
                azure: { configured: false, resourceName: false, deploymentName: false, apiVersion: false },
            },
            rateLimit: { perUser: 20, perOrganization: 120, perApp: 600 },
            spend: { warning: null, kvBound: true },
            keyring: { present: true, currentKeyId: 'k1', keyIds: ['k1'], source: 'secret' },
            secrets: [
                {
                    key: 'CFAI_GATEWAY_TOKEN',
                    present: true,
                    role: 'optional',
                    note: 'Required only when the gateway is authenticated.',
                },
            ],
            tasks: [
                {
                    key: 'assist',
                    label: 'Assistant',
                    mode: null,
                    gate: 'soft',
                    modelPolicy: 'tenant-preferred',
                    defaultModel: null,
                    requiredCapabilities: [],
                    pinnedModels: null,
                    maxTokens: 1024,
                    platformRouteGaps: [],
                },
                {
                    key: 'scan',
                    label: 'Image extraction',
                    mode: null,
                    gate: 'soft',
                    modelPolicy: 'tenant-preferred',
                    defaultModel: null,
                    requiredCapabilities: ['vision', 'json'],
                    pinnedModels: null,
                    maxTokens: 4096,
                    platformRouteGaps: ['vision'],
                },
            ],
            providers: [
                {
                    id: 'openai',
                    displayName: 'OpenAI',
                    tenantSelectable: true,
                    requiresKey: true,
                    wireVerified: true,
                    unservable: false,
                    docsUrl: 'https://platform.openai.com/api-keys',
                    gatewayDocs: 'https://developers.cloudflare.com/ai-gateway/usage/providers/openai/',
                    keyEnv: 'CFAI_OPENAI_API_KEY',
                },
            ],
            bindings: { kv: true, workersAi: true },
        },
        isLoading: false,
        error: null,
    }),
}));

vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock('@/components/ErrorBoundary', () => ({ ApiErrorDisplay: () => null }));

import { AdminAiPage } from '../AiPage';
import { aiReadiness, whoPays } from '../ai-readiness';

describe('AdminAiPage', () => {
    it('renders the live gateway identity and operator dials', () => {
        render(<AdminAiPage />);

        expect(screen.getByRole('heading', { name: 'AI gateway' })).toBeTruthy();
        expect(screen.getByText('cloudflare-ai-gateway')).toBeTruthy();
        expect(screen.getByText('user-then-org')).toBeTruthy();
        expect(screen.getByText('Assistant')).toBeTruthy();
        expect(screen.getByText('CFAI_GATEWAY_TOKEN')).toBeTruthy();
        expect(screen.getAllByText(/production/).length).toBeGreaterThan(0);
        expect(screen.queryByText(/sk-/)).toBeNull();
    });

    it('says a call can be made, and has nothing left to set', () => {
        render(<AdminAiPage />);
        expect(screen.getByText("AI works, on people's own keys and on yours")).toBeTruthy();
        expect(screen.queryByText('To do')).toBeNull();
    });

    it("shows each task's output budget and flags a task its platform route cannot carry", () => {
        render(<AdminAiPage />);
        expect(screen.getByText(/4,096 max tokens/)).toBeTruthy();
        expect(screen.getByText(/platform route cannot carry vision/)).toBeTruthy();
        // Only the task with a gap is flagged.
        expect(screen.getAllByText(/platform route cannot carry/)).toHaveLength(1);
    });
});

describe('aiReadiness', () => {
    // A fresh deployment, as GET /api/admin/ai/config answers it
    const fresh = {
        packageEnabled: true,
        gateway: { accountId: null, name: null, tokenPresent: false, apiTokenPresent: false },
        dials: { byokEnabled: true },
        platform: {
            provider: null,
            model: null,
            providerKeyPresent: false,
            providerKeyEnv: null,
            billing: null,
            routeUsable: false,
            missing: ['Set CLOUDFLARE_ACCOUNT_ID.', 'Unified Billing cannot serve dynamic routes for tasks: scan.'],
        },
        keyring: { present: false },
        spend: { warning: null },
        tasks: [{ defaultModel: null }],
    } as never as Parameters<typeof aiReadiness>[0];
    const open = (route: { steps: { done: boolean; set: { name: string } }[] } | null) =>
        route?.steps.filter((step) => !step.done).map((step) => step.set.name);

    it('names each missing thing once, and keeps what the server says beyond that', () => {
        const result = aiReadiness(fresh);
        expect(result.verdict).toBe('No AI call can be made yet');
        expect(open(result.theirs)).toEqual([
            'AI_CREDENTIAL_SECRET',
            'CLOUDFLARE_ACCOUNT_ID',
            'CFAI_GATEWAY_NAME',
            'CFAI_GATEWAY_TOKEN',
        ]);
        expect(open(result.yours)).toEqual([
            'features.ottaai.platformProvider',
            'features.ottaai.platformModel',
            'CFAI_OPENAI_API_KEY',
        ]);
        expect(result.notes).toEqual(['Unified Billing cannot serve dynamic routes for tasks: scan.']);
    });

    it('puts the shared steps in the only list when the app takes no keys, and asks for the right token', () => {
        const result = aiReadiness({
            ...fresh,
            dials: { ...fresh.dials, byokEnabled: false },
            platform: { ...fresh.platform, billing: 'unified' },
        });
        expect(result.theirs).toBeNull();
        expect(open(result.yours)).toEqual([
            'CLOUDFLARE_ACCOUNT_ID',
            'CFAI_GATEWAY_NAME',
            'features.ottaai.platformProvider',
            'features.ottaai.platformModel',
            'CFAI_API_TOKEN',
        ]);
    });

    it('stays loud while calls can be paid for without a limit', () => {
        const paid = { ...fresh, platform: { ...fresh.platform, routeUsable: true } };
        expect(aiReadiness(fresh).tone).toBe('warn');
        expect(aiReadiness(paid).tone).toBe('plain');
        expect(aiReadiness({ ...paid, spend: { ...fresh.spend, warning: 'OBCF_KV is not bound.' } }).tone).toBe('warn');
        expect(aiReadiness({ ...paid, configurationError: 'The secret is too short.' }).tone).toBe('bad');
    });

    it('says whose key a task runs on', () => {
        expect(whoPays({ gate: 'soft', mode: 'platform' })).toBe('Your key');
        expect(whoPays({ gate: 'required', mode: 'byok' })).toMatch(/does not run/);
        expect(whoPays({ gate: 'soft', mode: 'auto' })).toBe("The person's own key, then yours");
    });
});
