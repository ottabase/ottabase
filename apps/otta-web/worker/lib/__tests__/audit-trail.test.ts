import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), logAudit: vi.fn() }));

vi.mock('@ottabase/auth/backend', () => ({ getSession: mocks.getSession }));
vi.mock('@ottabase/ottaorm/models', () => ({ AuditLog: { log: mocks.logAudit } }));
vi.mock('../utils', () => ({ getClientIpAddress: (request: Request) => request.headers.get('cf-connecting-ip') }));
vi.mock('../../../ottabase/config.loader', () => ({ getOttabaseConfig: () => ({ appId: 'web' }) }));
vi.mock('../auth-utils', () => ({ getAuthOptions: () => ({}) }));

import type { WorkerCtx } from '../api-context';
import { AUDITED, auditOutcome, auditRuleFor, auditTrail, keptFields } from '../audit-trail';

const asha = { user: { id: 'u1', email: 'asha@example.com', organizationId: 'org-home' } };

async function send(method: string, path: string, body: unknown, answer: Response) {
    const waiting: Promise<unknown>[] = [];
    const request = new Request(`https://app.test${path}`, {
        method,
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const next = vi.fn(async () => {
        // The handler still gets the whole body
        if (body !== undefined) expect(await request.json()).toEqual(body);
        return answer;
    });
    const c = {
        req: request,
        env: { OBCF_D1: {} },
        ctx: { waitUntil: (work: Promise<unknown>) => waiting.push(work) },
        path,
        method,
    } as unknown as WorkerCtx;
    const response = await auditTrail(c, next);
    await Promise.all(waiting);
    return { response, next, row: mocks.logAudit.mock.calls[0]?.[0] };
}

beforeEach(() => {
    mocks.getSession.mockReset().mockResolvedValue(asha);
    mocks.logAudit.mockReset().mockResolvedValue(undefined);
});

describe('auditRuleFor', () => {
    it('finds the rule and reads the path', () => {
        const hit = auditRuleFor('DELETE', '/api/admin/organizations/o1/members/m2');
        expect(hit?.rule).toMatchObject({ action: 'remove', resource: 'organization_member' });
        expect(hit?.params).toEqual({ organizationId: 'o1', memberId: 'm2' });
        expect(auditRuleFor('DELETE', '/api/admin/db/tables/posts/rows/7')?.params).toEqual({ '*': 'posts/rows/7' });
    });

    it('leaves reads and unlisted routes alone', () => {
        expect(auditRuleFor('GET', '/api/admin/roles')).toBeNull();
        expect(auditRuleFor('POST', '/api/webhooks/w1/test')).toBeNull();
        expect(auditRuleFor('POST', '/api/ottaorm/posts')).toBeNull();
    });

    it('names one rule per request', () => {
        expect(new Set(AUDITED.map((rule) => rule.on)).size).toBe(AUDITED.length);
    });
});

describe('keptFields', () => {
    it('keeps the named fields and only the names of the rest', () => {
        const { kept, fields } = keptFields({ email: 'ravi@example.com', role: 'admin', password: 'hunter2' }, [
            'email',
            'role',
        ]);
        expect(kept).toEqual({ email: 'ravi@example.com', role: 'admin' });
        expect(fields).toEqual(['email', 'role', 'password']);
        expect(JSON.stringify({ kept, fields })).not.toContain('hunter2');
    });

    it('does not keep a password typed into the email field', () => {
        expect(keptFields({ email: 'My-Secret-1!' }, ['email']).kept).toEqual({});
    });
});

describe('auditOutcome', () => {
    const rule = AUDITED.find((entry) => entry.action === 'invite')!;
    const signIn = AUDITED.find((entry) => entry.refusalsOnly)!;

    it('records what happened and what was refused, not typing mistakes', () => {
        expect(auditOutcome(201, rule, true)).toBe('success');
        expect(auditOutcome(403, rule, true)).toBe('failure');
        expect(auditOutcome(500, rule, true)).toBe('error');
        expect(auditOutcome(422, rule, true)).toBeNull();
        expect(auditOutcome(401, rule, false)).toBeNull();
    });

    it('records a refused sign-in, and leaves the successful one to the sign-in hook', () => {
        expect(auditOutcome(401, signIn, false)).toBe('failure');
        expect(auditOutcome(200, signIn, false)).toBeNull();
    });
});

describe('auditTrail', () => {
    it('writes who did what, where, and to whom', async () => {
        const { response, row } = await send(
            'POST',
            '/api/admin/organizations/o1/members/invite',
            { email: 'ravi@example.com', role: 'admin' },
            Response.json({ data: { id: 'm9' } }, { status: 201 }),
        );
        expect(await response!.json()).toEqual({ data: { id: 'm9' } });
        expect(row).toMatchObject({
            appId: 'web',
            userId: 'u1',
            userEmail: 'asha@example.com',
            organizationId: 'o1',
            action: 'invite',
            resourceType: 'organization_member',
            resourceId: 'm9',
            changes: { email: { to: 'ravi@example.com' }, role: { to: 'admin' } },
            ipAddress: '203.0.113.7',
            status: 'success',
        });
    });

    it('puts the row on the trail of the organization acted on, or of the platform', async () => {
        const refused = await send(
            'PATCH',
            '/api/ottaorm/organizations/o2',
            { name: 'Mine' },
            new Response(null, { status: 403 }),
        );
        expect(refused.row).toMatchObject({ organizationId: 'o2', status: 'failure' });

        mocks.logAudit.mockClear();
        const backup = await send('POST', '/api/vault/backups', {}, Response.json({ data: { id: 'b1' } }));
        expect(backup.row).toMatchObject({ resourceId: 'b1', userId: 'u1' });
        expect(backup.row.organizationId).toBeUndefined();
    });

    it('never stores the key a new API key answers with', async () => {
        const { row } = await send(
            'POST',
            '/api/keys',
            { name: 'CI' },
            Response.json({ data: { key: 'ok_live_123', record: { id: 'k1' } } }),
        );
        expect(row.resourceId).toBe('k1');
        expect(JSON.stringify(row)).not.toContain('ok_live_123');
    });

    it('knows who signed out, asking before the session ends', async () => {
        const { row } = await send('POST', '/api/auth/signout', undefined, Response.json({ success: true }));
        expect(row).toMatchObject({ action: 'logout', userId: 'u1' });
    });

    it('records a wrong password under the address that was tried', async () => {
        mocks.getSession.mockResolvedValue(null);
        const { row } = await send(
            'POST',
            '/api/auth/callback/credentials',
            { email: 'asha@example.com', password: 'wrong' },
            Response.json({ error: 'no' }, { status: 401 }),
        );
        expect(row).toMatchObject({ action: 'login', userEmail: 'asha@example.com', status: 'failure' });
        expect(row.userId).toBeUndefined();
        expect(JSON.stringify(row)).not.toContain('wrong');
    });

    it('puts a webhook on the trail of the organization that owns it', async () => {
        const { row } = await send('DELETE', '/api/webhooks/w1', undefined, Response.json({ ok: true }));
        expect(row).toMatchObject({ resourceType: 'webhook', resourceId: 'w1', organizationId: 'org-home' });
    });

    it('names the organization the handler acts on, however the address was written', async () => {
        const path = '/api/admin/organizations/%6Frg-1/members/m1';
        const { row } = await send('DELETE', path, undefined, Response.json({ ok: true }));
        expect(row).toMatchObject({ organizationId: 'org-1', resourceId: 'm1' });
        expect(auditRuleFor('DELETE', '/api/keys/%E0%A4%A')?.params).toEqual({ id: '%E0%A4%A' });
    });

    it('keeps a row small whatever is sent', async () => {
        const long = await send(
            'POST',
            '/api/keys',
            { ['k'.repeat(20_000)]: 1 },
            Response.json({ id: 'x'.repeat(9000) }),
        );
        expect(JSON.stringify(long.row).length).toBeLessThan(1000);

        mocks.logAudit.mockClear();
        const huge = await send('POST', '/api/keys', { name: 'n'.repeat(100_000) }, Response.json({ id: 'k1' }));
        expect(huge.row).toMatchObject({ resourceId: 'k1', changes: undefined });
    });

    it('writes no sign-out for somebody who was not signed in, and a refused second factor for anybody', async () => {
        mocks.getSession.mockResolvedValue(null);
        const out = await send('POST', '/api/auth/signout', { csrfToken: 't' }, Response.json({ ok: true }));
        expect(out.row).toBeUndefined();
        const refused = new Response('{}', { status: 401 });
        const { row } = await send('POST', '/api/auth/two-factor/challenge', { code: '1' }, refused);
        expect(row).toMatchObject({ action: 'login', status: 'failure' });
        expect(JSON.stringify(row)).not.toContain('"1"');
    });

    describe('of a migration', () => {
        const migrate = (body: unknown, answer: unknown, status = 200) =>
            send('POST', '/api/ottaorm/init', body, Response.json(answer, { status }));

        it('says what changed, by name', async () => {
            const changes = { 'columns added': ['posts.subtitle', 'posts.kicker'], 'tasks scheduled': [] };
            const { row } = await migrate({}, { success: true, changes });
            expect(row).toMatchObject({ action: 'migrate', userId: 'u1', status: 'success' });
            expect(row.changes).toEqual({ 'columns added': { to: 'posts.subtitle, posts.kicker' } });
        });

        it('leaves no row for a question, or for a run with nothing to do', async () => {
            const changes = { 'tables created': ['posts'] };
            expect((await migrate({ dryRun: true }, { dryRun: true, changes })).row).toBeUndefined();
            expect((await migrate({ dryRun: true }, { error: 'x' }, 500)).row).toBeUndefined();
            expect((await migrate({}, { success: true, changes: {} })).row).toBeUndefined();
        });

        it('keeps the trail of a run that failed after it had changed something, and of one that broke', async () => {
            const dropped = { 'columns dropped': ['posts.mood'] };
            const { row } = await migrate(
                { allowDestructive: true },
                { failures: ['Failed to add x'], changes: dropped },
            );
            expect(row).toMatchObject({ status: 'error', changes: { 'columns dropped': { to: 'posts.mood' } } });
            mocks.logAudit.mockClear();
            expect((await migrate({}, { error: 'x' }, 500)).row).toMatchObject({ status: 'error' });
        });

        it('counts the names that do not fit', async () => {
            const tables = Array.from({ length: 60 }, (_, index) => `a_table_with_a_name_${index}`);
            const { row } = await migrate({}, { success: true, changes: { 'tables created': tables } });
            expect(row.changes['tables created'].to).toMatch(/^a_table_with_a_name_0, .+ and 5\d more$/);
            expect(row.changes['tables created'].to.length).toBeLessThanOrEqual(200);
        });
    });

    it('never fails the request when the row cannot be written', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.logAudit.mockRejectedValue(new Error('D1 is away'));
        const { response } = await send('DELETE', '/api/keys/k1', undefined, new Response(null, { status: 204 }));
        expect(response!.status).toBe(204);
    });

    it('does not read the session for requests it does not record', async () => {
        const { next, row } = await send('GET', '/api/admin/roles', undefined, Response.json([]));
        expect(next).toHaveBeenCalledOnce();
        expect(mocks.getSession).not.toHaveBeenCalled();
        expect(row).toBeUndefined();
    });
});
