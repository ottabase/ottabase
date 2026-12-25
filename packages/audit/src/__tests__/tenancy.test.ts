import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auditLog } = vi.hoisted(() => ({ auditLog: vi.fn() }));
vi.mock('@ottabase/ottaorm/models', () => ({ AuditLog: { log: auditLog } }));

import { Audit, withAudit } from '../middleware';
import { logAuth, logCreate, logDelete, logFailure, logRead, logRoleAssign, logRoleRemove, logUpdate } from '../utils';

const context = { userId: 'u1', organizationId: 'org-1', appId: 'web' };

describe('log helpers keep tenancy', () => {
    beforeEach(() => auditLog.mockReset());

    it.each([
        ['logCreate', () => logCreate('post', 'p1', {}, context)],
        ['logUpdate', () => logUpdate('post', 'p1', {}, context)],
        ['logDelete', () => logDelete('post', 'p1', context)],
        ['logRead', () => logRead('post', 'p1', context)],
        ['logAuth', () => logAuth('login', 'u1', 'u@x.io', context)],
        ['logRoleAssign', () => logRoleAssign('u2', 'r1', 'admin', 'u1', context)],
        ['logRoleRemove', () => logRoleRemove('u2', 'r1', 'admin', 'u1', context)],
        ['logFailure', () => logFailure('create', 'post', 'boom', context)],
    ])('%s writes organizationId and appId', async (_name, call) => {
        await call();
        expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-1', appId: 'web' }));
    });
});

describe('withAudit actor', () => {
    beforeEach(() => auditLog.mockReset());

    it('ignores a client-supplied x-user-id header', async () => {
        const handler = withAudit(async (_request: Request) => new Response('ok'), { resourceType: 'post' });
        await handler(new Request('https://x.io/api', { method: 'POST', headers: { 'x-user-id': 'victim' } }));

        expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({ userId: undefined }));
    });

    it('takes identity and tenancy from getActor', async () => {
        const handler = withAudit(async (_request: Request) => new Response('ok'), {
            resourceType: 'post',
            getActor: () => ({ userId: 'u1', userEmail: 'u@x.io', organizationId: 'org-1', appId: 'web' }),
        });
        await handler(new Request('https://x.io/api', { method: 'POST' }));

        expect(auditLog).toHaveBeenCalledWith(
            expect.objectContaining({ userId: 'u1', userEmail: 'u@x.io', organizationId: 'org-1', appId: 'web' }),
        );
    });
});

describe('an audit row that cannot be written', () => {
    beforeEach(() => {
        auditLog.mockReset().mockRejectedValue(new Error('D1 is down'));
    });
    const post = () => new Request('https://x.io/api', { method: 'POST' });

    it('does not fail a request that is done, nor call it an error', async () => {
        const handler = withAudit(async (_request: Request) => new Response('saved', { status: 201 }), {
            resourceType: 'post',
        });
        const response = await handler(post());
        expect(response.status).toBe(201);
        expect(await response.text()).toBe('saved');
        expect(auditLog).toHaveBeenCalledTimes(1);
    });

    it('nor does a getChanges that throws', async () => {
        const handler = withAudit(async (_request: Request) => new Response('saved'), {
            resourceType: 'post',
            getChanges: () => Promise.reject(new Error('Body already read')),
        });
        expect((await handler(post())).status).toBe(200);
    });

    it("leaves a failed request with the handler's own error", async () => {
        const handler = withAudit((_request: Request): Promise<Response> => Promise.reject(new Error('No stock')), {
            resourceType: 'post',
        });
        await expect(handler(post())).rejects.toThrow('No stock');
        expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({ status: 'failure', errorMessage: 'No stock' }));
    });

    it('is the same for a method with @Audit', async () => {
        const run = (method: () => Promise<string>) => {
            const descriptor: PropertyDescriptor = { value: method };
            Audit({ resourceType: 'post' })({}, 'save', descriptor);
            return descriptor.value({}) as Promise<string>;
        };
        await expect(run(async () => 'saved')).resolves.toBe('saved');
        await expect(run(() => Promise.reject(new Error('No stock')))).rejects.toThrow('No stock');
    });
});
