import { describe, expect, it } from 'vitest';
// Import the source module that backs the pure `@ottabase/auth/config` subpath.
// These helpers use type-only imports, so this entry must stay free of any UI deps
// (@ottabase/ui / lucide-react live only on `@ottabase/auth/components`).
import {
    getConfiguredSocialProviders,
    getLoginConfig,
    isCredentialsConfigured,
    isEmailProviderConfigured,
} from '../components/helpers';
import { resolveMagicLinkSender } from '../providers/email';
import type { ProviderEnv } from '../providers';

describe('@ottabase/auth/config boundary', () => {
    it('exposes the pure login-config helpers', () => {
        expect(typeof getLoginConfig).toBe('function');
        expect(typeof getConfiguredSocialProviders).toBe('function');
        expect(typeof isCredentialsConfigured).toBe('function');
        expect(typeof isEmailProviderConfigured).toBe('function');
    });

    it('getLoginConfig derives a config object from env vars', () => {
        // Empty env: no social providers, credentials on by default, no email sender.
        const config = getLoginConfig({} as ProviderEnv);

        expect(config).toEqual({
            socialProviders: [],
            showCredentials: true,
            showMagicLink: false,
            hasSocialProviders: false,
            hasEmailProvider: false,
        });
    });

    it('reflects configured providers and disabled credentials', () => {
        const env = {
            GOOGLE_CLIENT_ID: 'id',
            GOOGLE_CLIENT_SECRET: 'secret',
            EMAIL_RESEND_API_KEY: 're_123',
            AUTH_DISABLE_CREDENTIALS: 'true',
        } as unknown as ProviderEnv;

        const config = getLoginConfig(env);

        expect(config.showCredentials).toBe(false);
        expect(config.showMagicLink).toBe(true);
        expect(config.hasSocialProviders).toBe(true);
        expect(config.socialProviders).toEqual([{ id: 'google', name: 'Google' }]);
    });

    it('offers a magic link for any provider that carries transactional mail', () => {
        const kv = {};
        const envs: ProviderEnv[] = [
            { OBCF_EMAIL: { send: async () => ({}) } }, // Cloudflare Email Service, no key at all
            { AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 'secret' },
            { EMAIL_SERVER: 'smtp://localhost:2525' },
            { DEV_EMAIL_TRAP_ENABLED: 'true', OBCF_KV: kv },
        ];
        for (const env of envs) expect(isEmailProviderConfigured(env)).toBe(true);
        // Half an SES credential, or a trap with no KV, is not a provider.
        expect(isEmailProviderConfigured({ AWS_ACCESS_KEY_ID: 'id' })).toBe(false);
        expect(isEmailProviderConfigured({ DEV_EMAIL_TRAP_ENABLED: 'true' })).toBe(false);
    });
});

describe('resolveMagicLinkSender', () => {
    it('is null when nothing carries transactional mail, so the route can say so', () => {
        expect(resolveMagicLinkSender({})).toBeNull();
        // A provider named in env but not configured is not quietly swapped for another.
        expect(resolveMagicLinkSender({ EMAIL_RESEND_API_KEY: 're_123', EMAIL_PROVIDER: 'ses' })).toBeNull();
    });

    it('sends the link through the Cloudflare binding when that is the provider', async () => {
        const sent: Array<{ to: unknown; from: unknown; subject: string; html?: string }> = [];
        const sender = resolveMagicLinkSender(
            {
                OBCF_EMAIL: {
                    send: async (message: (typeof sent)[number]) => {
                        sent.push(message);
                        return { messageId: 'cf-1' };
                    },
                },
                EMAIL_FROM: 'noreply@example.com',
            },
            { appName: 'Acme' },
        );

        await sender!.send({
            identifier: 'ada@example.com',
            url: 'https://app.example.com/api/auth/callback/email?token=t',
        });

        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({
            from: 'noreply@example.com',
            to: ['ada@example.com'],
            subject: 'Sign in to Acme',
        });
        expect(sent[0]!.html).toContain('https://app.example.com/api/auth/callback/email?token=t');
    });

    it('throws the provider reason when the send is refused, so the route drops the token', async () => {
        const sender = resolveMagicLinkSender({
            OBCF_EMAIL: {
                send: async () => {
                    throw Object.assign(new Error('not onboarded'), { code: 'E_SENDER_DOMAIN_NOT_AVAILABLE' });
                },
            },
        });
        await expect(sender!.send({ identifier: 'ada@example.com', url: 'https://x.example/y' })).rejects.toThrow(
            /E_SENDER_DOMAIN_NOT_AVAILABLE/,
        );
    });

    it('names the app as its mailer brands it, not the framework', async () => {
        const { setEmailBrand } = await import('@ottabase/email/render');
        const sent: { subject: string; html?: string }[] = [];
        const sender = resolveMagicLinkSender(
            { EMAIL_RESEND_API_KEY: 're_123' },
            {
                mailer: async () => {
                    setEmailBrand({ brandName: 'Fernhill Print' });
                    return {
                        from: 'app@example.com',
                        mailer: {
                            provider: 'held',
                            send: async (input) => (sent.push(input as never), { provider: 'held', success: true }),
                        },
                    };
                },
            },
        );
        await sender!.send({ identifier: 'ada@example.com', url: 'https://x.example/y' });
        setEmailBrand({});
        expect(sent[0]!.subject).toBe('Sign in to Fernhill Print');
        expect(sent[0]!.html).not.toContain('Ottabase');
    });

    it("sends through the app's mailer when it passes one, so the app's mail policy applies", async () => {
        const sent: string[] = [];
        const sender = resolveMagicLinkSender(
            { EMAIL_RESEND_API_KEY: 're_123' },
            {
                mailer: async () => ({
                    from: 'app@example.com',
                    mailer: {
                        provider: 'held',
                        send: async (input) => (sent.push(String(input.to)), { provider: 'held', success: true }),
                    },
                }),
            },
        );
        await sender!.send({ identifier: 'ada@example.com', url: 'https://x.example/y' });
        expect(sent).toEqual(['ada@example.com']);
    });
});
