// `authorizeOrgHubAction` is the hub's gate for a caller WITHOUT platform scope (an agent key or
// the in-app assistant acting as an organization member). A hub model whose rows are shared by the
// whole app (RLS level app or public, a custom policy that filters nothing, or no policy) must never be written or acted on by such a caller,
// even when they hold org:admin and the model's write permission. No real OSS model is both an
// `org` hub model with an action AND app-shared, so this gate is exercised here with a controlled
// registry and RLS registry rather than a live model.

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Level = 'tenant' | 'user' | 'app' | 'public' | 'custom' | undefined;

// The one hub model under test, and the RLS level the registry reports for it. Each test sets these.
let modelEntry: { model: Record<string, unknown> } | null = null;
let policyLevel: Level = undefined;
// For a custom policy: whether it filters rows (as the posts policy does).
let policyFilters = false;

vi.mock('@ottabase/ottaorm', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@ottabase/ottaorm')>()),
    getCrudHubModel: (entity: string) =>
        modelEntry && (modelEntry.model as { entity?: string }).entity === entity ? modelEntry : null,
    globalRLS: {
        getPolicy: (_entity: string) =>
            policyLevel === undefined
                ? undefined
                : { policy: { level: policyLevel, ...(policyFilters ? { filter: () => ({}) } : {}) } },
    },
}));

import { authorizeOrgHubAction } from '../admin-crudhub';

const orgModel = (level: Level) => {
    policyLevel = level;
    modelEntry = {
        model: { entity: 'terms', admin: { enabled: true, scope: 'org', permissions: { write: 'terms:write' } } },
    };
};

const status = (r: Response | null) => (r === null ? 'allowed' : r.status);

beforeEach(() => {
    modelEntry = null;
    policyLevel = undefined;
    policyFilters = false;
});

describe('authorizeOrgHubAction (the hub action gate for a token acting as an org member)', () => {
    it('refuses an app-shared org model, even with org:admin and the write permission', async () => {
        orgModel('app');
        const denied = authorizeOrgHubAction('terms', ['org:admin', 'terms:write']);
        expect(status(denied)).toBe(403);
        expect(await (denied as Response).json()).toMatchObject({ code: 'FORBIDDEN' });
    });

    it('refuses a public org model the same way', () => {
        orgModel('public');
        expect(status(authorizeOrgHubAction('terms', ['org:admin', 'terms:write']))).toBe(403);
    });

    it('refuses an org model with no registered policy (fail-safe default)', () => {
        orgModel(undefined);
        expect(status(authorizeOrgHubAction('terms', ['org:admin', 'terms:write']))).toBe(403);
    });

    it('allows a tenant-scoped org model (what org mode makes the blog vocabulary)', () => {
        orgModel('tenant');
        expect(status(authorizeOrgHubAction('terms', ['org:admin', 'terms:write']))).toBe('allowed');
    });

    it('allows a user-scoped org model', () => {
        orgModel('user');
        expect(status(authorizeOrgHubAction('terms', ['org:admin', 'terms:write']))).toBe('allowed');
    });

    it('allows a custom policy that filters rows (as the posts policy does)', () => {
        orgModel('custom');
        policyFilters = true;
        expect(status(authorizeOrgHubAction('terms', ['org:admin', 'terms:write']))).toBe('allowed');
    });

    it('refuses a custom policy that filters nothing: it is shared by the whole app', () => {
        orgModel('custom');
        expect(status(authorizeOrgHubAction('terms', ['org:admin', 'terms:write']))).toBe(403);
    });

    it('refuses before the shared check when org:admin is missing', () => {
        orgModel('tenant');
        expect(status(authorizeOrgHubAction('terms', ['terms:write']))).toBe(403);
    });

    it('refuses before the shared check when the write permission is missing', () => {
        orgModel('tenant');
        expect(status(authorizeOrgHubAction('terms', ['org:admin']))).toBe(403);
    });
});
