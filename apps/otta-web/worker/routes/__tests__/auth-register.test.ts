import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAuthRegister, handlePasswordChange, handlePasswordResetConfirm, handleVerifyEmail } from '../auth';

const mocks = vi.hoisted(() => ({
    userFirst: vi.fn(),
    userCreate: vi.fn(),
    userDelete: vi.fn(),
    provisionOrganization: vi.fn(),
    enforceRateLimit: vi.fn(),
    sendDemoWelcomeEmail: vi.fn(),
    emitAccountEvent: vi.fn(),
    recordSignUp: vi.fn(),
    consumeToken: vi.fn(),
    userFind: vi.fn(),
    userUpdate: vi.fn(),
    getSession: vi.fn(),
    readSessionIdentity: vi.fn(),
    verifyPassword: vi.fn(),
    createSessionCookieForUser: vi.fn(),
    passwordAttemptRefused: vi.fn(),
    clearPasswordAttempts: vi.fn(),
}));

vi.mock('@ottabase/auth/backend', () => ({
    completeSignIn: vi.fn(async () => ({ cookie: 'session=jwt', session: {} })),
    createSessionCookieForUser: mocks.createSessionCookieForUser,
    getSession: mocks.getSession,
    handleAuthRequest: vi.fn(),
    hashPassword: vi.fn(async () => 'hashed-password'),
    hashToken: vi.fn(),
    markAccessEnded: vi.fn(),
    requestLocaleDefaults: vi.fn(() => ({ timezone: null, locale: null })),
    requireCsrf: vi.fn(async () => null),
    revokeAllUserSessions: vi.fn(),
    verifyPassword: mocks.verifyPassword,
    readSessionIdentity: mocks.readSessionIdentity,
    passwordAttemptRefused: mocks.passwordAttemptRefused,
    clearPasswordAttempts: mocks.clearPasswordAttempts,
}));

vi.mock('@ottabase/auth/config', () => ({
    getLoginConfig: vi.fn(() => ({})),
}));

vi.mock('@ottabase/db/drizzle-d1', () => ({
    createD1Driver: vi.fn(() => ({})),
}));

vi.mock('@ottabase/email', () => ({
    sendTemplatedEmail: vi.fn(),
}));

vi.mock('@ottabase/ottaorm', () => ({
    ConcurrentMutationError: class extends Error {},
    registerConnection: vi.fn(),
}));

vi.mock('../../lib/email-brand', () => ({ applyEmailBrand: vi.fn() }));

vi.mock('@ottabase/ottaorm/models', () => ({
    Authenticator: { listForUser: vi.fn(async () => []) },
    OrganizationMember: {},
    User: {
        first: mocks.userFirst,
        create: mocks.userCreate,
        delete: mocks.userDelete,
        find: mocks.userFind,
        update: mocks.userUpdate,
        updateConstrained: mocks.userUpdate,
        imageUrl: () => null,
    },
    VerificationToken: { consumeByIdentifierAndToken: mocks.consumeToken },
}));

vi.mock('../../../ottabase/config.loader', () => ({
    getOttabaseConfig: vi.fn(() => ({ features: { referrals: { enabled: false } } })),
}));

// otta:begin referrals
vi.mock('../../../ottabase/helpers/referral-attribution', () => ({
    processReferralAttribution: vi.fn(),
}));
// otta:end referrals

// otta:begin apikeys
vi.mock('../../../ottabase/packages/apikeys', () => ({ apiKeys: { revokeAllForUser: vi.fn() } }));
// otta:end apikeys
// otta:begin oauth-server
vi.mock('../../../ottabase/packages/oauth-server', () => ({ oauthServer: { revokeAllForUser: vi.fn() } }));
// otta:end oauth-server

vi.mock('../../../src/email/templates', () => ({
    registerAppEmailTemplates: vi.fn(),
}));

vi.mock('../../lib/auth-utils', () => ({
    bumpProfileVersion: vi.fn(),
    createVerificationToken: vi.fn(),
    emitAccountEvent: mocks.emitAccountEvent,
    recordSignUp: mocks.recordSignUp,
    getAuthOptions: vi.fn(() => ({})),
    getUserLinkedAccounts: vi.fn(),
    resolveMailer: vi.fn(),
    sendDemoWelcomeEmail: mocks.sendDemoWelcomeEmail,
}));

vi.mock('../../lib/rate-limiting', () => ({
    enforceRateLimit: mocks.enforceRateLimit,
}));

vi.mock('../../lib/user-provisioning', () => ({
    provisionDefaultOrganizationForUser: mocks.provisionOrganization,
    signupRoleFallbacks: () => ['member', 'viewer'],
}));

function createUserModel() {
    const values: Record<string, unknown> = {
        id: 'user-1',
        email: 'founder@example.com',
        name: 'Founder',
    };
    return {
        get: (key: string) => values[key],
        toJson: () => ({ ...values }),
    };
}

describe('handleAuthRegister provisioning boundary', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.enforceRateLimit.mockResolvedValue(null);
        mocks.userFirst.mockResolvedValue(null);
        mocks.userCreate.mockResolvedValue(createUserModel());
        mocks.userDelete.mockResolvedValue(true);
        mocks.provisionOrganization.mockRejectedValue(new Error('simulated organization failure'));
    });

    it('rolls back the new user and returns a structured failure instead of a partial success', async () => {
        const request = new Request('https://app.example.com/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: 'founder@example.com',
                password: 'Str0ng!Password',
                name: 'Founder',
            }),
        });

        const response = await handleAuthRegister({
            request,
            env: {
                OBCF_D1: {},
                APP_ID: 'otta-web',
            } as any,
            url: new URL(request.url),
            withAuthCors: (value) => value,
        });
        const body = (await response.json()) as { error?: string; code?: string; success?: boolean };

        expect(response.status).toBe(500);
        expect(body).toMatchObject({
            error: 'Account workspace setup could not be completed. Please try again.',
            code: 'ACCOUNT_PROVISIONING_FAILED',
        });
        expect(body.success).not.toBe(true);
        expect(mocks.userDelete).toHaveBeenCalledWith('user-1');
    });

    it('sends the demo welcome once the workspace is provisioned (a no-op outside DEMO_MODE)', async () => {
        mocks.provisionOrganization.mockResolvedValue({
            organizationId: 'org-1',
            organizationRole: 'owner',
            assignedRole: 'owner',
        });
        const request = new Request('https://app.example.com/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'founder@example.com', password: 'Str0ng!Password', name: 'Founder' }),
        });

        const response = await handleAuthRegister({
            request,
            env: { OBCF_D1: {}, APP_ID: 'otta-web' } as any,
            url: new URL(request.url),
            withAuthCors: (value) => value,
        });

        expect(response.status).toBe(200);
        expect(mocks.sendDemoWelcomeEmail).toHaveBeenCalledWith(expect.anything(), 'founder@example.com');
        // The workspace RBAC roles are signupRoleFallbacks(), from features.authBehavior.signupRole.
        expect(mocks.provisionOrganization).toHaveBeenCalledWith(
            expect.objectContaining({ organizationRole: 'owner', roleFallbacks: ['member', 'viewer'] }),
        );
    });
});

describe('account events from the app’s own auth routes', () => {
    const registerRequest = () =>
        new Request('https://app.example.com/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'founder@example.com', password: 'Str0ng!Password', name: 'Founder' }),
        });
    const route = (request: Request) => ({
        request,
        env: { OBCF_D1: {}, APP_ID: 'otta-web' } as any,
        url: new URL(request.url),
        withAuthCors: (value: Response) => value,
    });

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.enforceRateLimit.mockResolvedValue(null);
        mocks.userFirst.mockResolvedValue(null);
        mocks.userCreate.mockResolvedValue(createUserModel());
    });

    it('a credentials sign-up announces user.created once, with its workspace', async () => {
        mocks.provisionOrganization.mockResolvedValue({
            organizationId: 'org-1',
            organizationRole: 'owner',
            assignedRole: 'owner',
        });

        expect((await handleAuthRegister(route(registerRequest()))).status).toBe(200);

        expect(mocks.emitAccountEvent).toHaveBeenCalledTimes(1);
        expect(mocks.emitAccountEvent).toHaveBeenCalledWith(expect.anything(), 'user.created', {
            userId: 'user-1',
            email: 'founder@example.com',
            name: 'Founder',
            organizationId: 'org-1',
            method: 'credentials',
            at: expect.any(Number),
        });
        // and it is on the audit trail, with the request it came on
        expect(mocks.recordSignUp).toHaveBeenCalledWith(
            expect.anything(),
            expect.any(Request),
            expect.objectContaining({ userId: 'user-1', organizationId: 'org-1' }),
        );
    });

    it('a sign-up rolled back for its workspace announces nothing', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        mocks.provisionOrganization.mockRejectedValue(new Error('simulated organization failure'));

        expect((await handleAuthRegister(route(registerRequest()))).status).toBe(500);
        expect(mocks.emitAccountEvent).not.toHaveBeenCalled();
        expect(mocks.recordSignUp).not.toHaveBeenCalled();
    });

    it('the verify link announces user.verified on the first verification only', async () => {
        const verify = () =>
            handleVerifyEmail(
                route(new Request('https://app.example.com/api/auth/verify-email?token=t&email=founder@example.com')),
            );
        mocks.consumeToken.mockResolvedValue({ get: () => Date.now() + 60_000 });
        const values: Record<string, unknown> = { id: 'user-1', emailVerified: null };
        const user = {
            get: (key: string) => values[key],
        };
        mocks.userFirst.mockResolvedValue(user);
        mocks.userUpdate.mockReset().mockImplementation(async (_id, fields) => Object.assign(values, fields));

        expect((await verify()).status).toBe(200);
        expect(mocks.emitAccountEvent).toHaveBeenCalledWith(expect.anything(), 'user.verified', {
            userId: 'user-1',
            email: 'founder@example.com',
            at: values.emailVerified,
        });

        // A second link (sign-up's, after a resent one was used) keeps the first time and says nothing.
        const first = values.emailVerified;
        expect((await verify()).status).toBe(200);
        expect(mocks.emitAccountEvent).toHaveBeenCalledTimes(1);
        expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
        expect(values.emailVerified).toBe(first);
    });
});

describe('handlePasswordChange', () => {
    it('reissues the session with the old sign-in time, so the password does not reopen the factor window', async () => {
        vi.clearAllMocks();
        mocks.enforceRateLimit.mockResolvedValue(null);
        mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
        mocks.readSessionIdentity.mockResolvedValue({
            userId: 'user-1',
            jti: 'old',
            createdMs: 1,
            authAt: 1_000,
            signInMethod: 'password',
        });
        const values: Record<string, unknown> = { id: 'user-1', email: 'a@example.com', passwordHash: 'old-hash' };
        mocks.userFind.mockResolvedValue({
            get: (key: string) => values[key],
            toJson: () => ({ ...values }),
        });
        mocks.userUpdate.mockImplementation(async (_id, fields) => Object.assign(values, fields));
        // The current password matches; the new one differs from it.
        mocks.verifyPassword.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
        mocks.createSessionCookieForUser.mockResolvedValue({ cookie: 'session=new', session: {} });

        const request = new Request('https://app.example.com/api/auth/password/change', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword: 'Old!Passw0rd', newPassword: 'N3w!Password' }),
        });
        const response = await handlePasswordChange({
            request,
            env: { OBCF_D1: {}, APP_ID: 'otta-web' } as any,
            url: new URL(request.url),
            withAuthCors: (value) => value,
        });

        expect(response.status).toBe(200);
        expect(mocks.createSessionCookieForUser).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'user-1', authAt: 1_000, signInMethod: 'password' }),
            expect.anything(),
            request,
            expect.anything(),
        );
        expect(mocks.clearPasswordAttempts).toHaveBeenCalledWith('user-1', 'change');
        // Written only over the password that was checked
        expect(mocks.userUpdate).toHaveBeenCalledWith('user-1', expect.anything(), {
            where: {},
            expected: { passwordHash: 'old-hash' },
        });
    });

    it('refuses a capped account before looking at the password', async () => {
        vi.clearAllMocks();
        mocks.enforceRateLimit.mockResolvedValue(null);
        mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
        mocks.userFind.mockResolvedValue({ get: () => 'old-hash' });
        mocks.passwordAttemptRefused.mockResolvedValueOnce(true);

        const request = new Request('https://app.example.com/api/auth/password/change', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword: 'Gue55!ng', newPassword: 'N3w!Password' }),
        });
        const response = await handlePasswordChange({
            request,
            env: { OBCF_D1: {}, APP_ID: 'otta-web' } as any,
            url: new URL(request.url),
            withAuthCors: (value) => value,
        });

        expect(response.status).toBe(429);
        expect(mocks.passwordAttemptRefused).toHaveBeenCalledWith('user-1', 'change');
        expect(mocks.verifyPassword).not.toHaveBeenCalled();
    });
});

describe('handlePasswordResetConfirm', () => {
    it('lifts the sign-in cap on the address, so the new password works at once', async () => {
        vi.clearAllMocks();
        mocks.enforceRateLimit.mockResolvedValue(null);
        mocks.consumeToken.mockResolvedValue({ get: () => Date.now() + 60_000 });
        mocks.userFirst.mockResolvedValue({ get: () => 'user-1' });
        mocks.clearPasswordAttempts.mockResolvedValue(undefined);

        const request = new Request('https://app.example.com/api/auth/password-reset/confirm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: ' A@Example.com ', token: 'reset-token', password: 'N3w!Password' }),
        });
        const response = await handlePasswordResetConfirm({
            request,
            env: { OBCF_D1: {}, APP_ID: 'otta-web' } as any,
            url: new URL(request.url),
            withAuthCors: (value) => value,
        });

        expect(response.status).toBe(200);
        expect(mocks.clearPasswordAttempts).toHaveBeenCalledWith('a@example.com');
        // The password and nothing else of the row
        expect(mocks.userUpdate).toHaveBeenCalledWith('user-1', { passwordHash: 'hashed-password' });
    });
});
