import { describe, expect, it } from 'vitest';
import { defineOttabaseConfig } from '../defineOttabaseConfig';
import { resolveConfigWithEnv } from '../resolveConfigWithEnv';

const baseInput = { appId: 'test-app', appName: 'Test App' };

describe('authBehavior account policy', () => {
    it('defaults to owner sign-ups and no OAuth claim of existing users', () => {
        const { authBehavior } = defineOttabaseConfig(baseInput).features;
        expect(authBehavior.signupRole).toBe('owner');
        expect(authBehavior.oauthClaimsUnclaimedUsers).toBe(false);
    });

    it('keeps the config file values through env resolution', () => {
        const config = defineOttabaseConfig({
            ...baseInput,
            features: {
                authBehavior: {
                    sessionMaxAge: 60,
                    requireEmailVerified: false,
                    disableCredentials: false,
                    verbose: false,
                    signupRole: 'member',
                    oauthClaimsUnclaimedUsers: true,
                },
            },
        });
        const { authBehavior } = resolveConfigWithEnv(config, { AUTH_VERBOSE: 'true' }).features;
        expect(authBehavior).toMatchObject({ signupRole: 'member', oauthClaimsUnclaimedUsers: true, verbose: true });
    });

    describe('a boolean env var over a file that says true', () => {
        const fileOn = defineOttabaseConfig({
            ...baseInput,
            features: {
                authBehavior: {
                    sessionMaxAge: 60,
                    verbose: false,
                    requireEmailVerified: true,
                    disableCredentials: true,
                },
            },
        });
        const resolved = (value: string | undefined) =>
            resolveConfigWithEnv(fileOn, { AUTH_REQUIRE_EMAIL_VERIFIED: value, AUTH_DISABLE_CREDENTIALS: value })
                .features.authBehavior;

        it.each(['false', '0', 'no', 'off', ' OFF '])('turns it off with %j', (value) => {
            expect(resolved(value)).toMatchObject({ requireEmailVerified: false, disableCredentials: false });
        });

        it.each(['true', '1', 'yes', 'ON'])('keeps it on with %j', (value) => {
            expect(resolved(value)).toMatchObject({ requireEmailVerified: true, disableCredentials: true });
        });

        it.each(['', '   ', 'maybe', 'enabled', 'y'])('ignores %j, so the file decides', (value) => {
            expect(resolved(value)).toMatchObject({ requireEmailVerified: true, disableCredentials: true });
        });
    });
});
