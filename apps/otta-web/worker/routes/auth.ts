import { getRequestCountry } from '@ottabase/analytics/track'; // otta:only referrals
import {
    buildClearSessionCookie,
    clearPasswordAttempts,
    completeSignIn,
    createSessionCookieForUser,
    getSession,
    handleAuthRequest,
    hashPassword,
    hashToken,
    markAccessEnded,
    passkeysAvailable,
    passwordAttemptRefused,
    readSessionIdentity,
    requestLocaleDefaults,
    requireCsrf,
    revokeAllUserSessions,
    SignInUnavailableError,
    verifyPassword,
} from '@ottabase/auth/backend';
import { getLoginConfig } from '@ottabase/auth/config';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { sendTemplatedEmail } from '@ottabase/email';
import { ConcurrentMutationError, registerConnection } from '@ottabase/ottaorm';
import { Authenticator, Organization, OrganizationMember, User, VerificationToken } from '@ottabase/ottaorm/models';
import { errorResponse, redactErrorForLog } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import { isEmail } from '@ottabase/utils/string';
import { canonicalLocale, canonicalTimezone } from '@ottabase/utils/timezone';
import { withNotice } from '@ottabase/utils/url';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { SUPPORTED_LANGUAGES } from '../../ottabase/locale';
import { TURNSTILE_ACTIONS } from '../../ottabase/turnstile';
import { processReferralAttribution } from '../../ottabase/helpers/referral-attribution'; // otta:only referrals
import { apiKeys } from '../../ottabase/packages/apikeys'; // otta:only apikeys
import { oauthServer } from '../../ottabase/packages/oauth-server'; // otta:only oauth-server
import { registerAppEmailTemplates } from '../../src/email/templates';
import {
    bumpProfileVersion,
    createVerificationToken,
    emitAccountEvent,
    recordSignUp,
    getAuthOptions,
    getUserLinkedAccounts,
    resolveMailer,
    sendDemoWelcomeEmail,
} from '../lib/auth-utils';
import { recordAudit } from '../lib/audit-record';
import { logMailRefused } from '../lib/email-provider';
import { enforceRateLimit } from '../lib/rate-limiting';
import { guardPublicForm, requireHuman } from '../lib/turnstile';
import { provisionDefaultOrganizationForUser, signupRoleFallbacks } from '../lib/user-provisioning';
import { getClientIpAddress, isStrongPassword, normalizeEmail, readJson } from '../lib/utils';

export interface AuthRouteContext {
    request: Request;
    env: CloudflareEnv;
    url: URL;
    withAuthCors: (response: Response) => Response;
}

function logAuthFailure(event: string, error: unknown): void {
    console.error(
        JSON.stringify({
            event,
            error: redactErrorForLog(error),
        }),
    );
}

/**
 * After a new password: end what was handed out while someone may have known the old one. A reset takes the account
 * back, so personal API keys go too; a change keeps them. Every step runs even when another fails. The mark comes first:
 * a session from before it hands out nothing that the steps below could miss (`markAccessEnded`). Returns what
 * could not be ended, in words for the person; null when all is.
 */
async function endOldAccess(userId: string, env: CloudflareEnv, via: 'reset' | 'change'): Promise<string | null> {
    const failed = new Set<string>();
    const end = async (what: string, message: string, step: () => Promise<unknown>) => {
        try {
            await step();
        } catch (error) {
            logAuthFailure(`auth_password_${via}_${what}_revocation_failed`, error);
            failed.add(message);
        }
    };
    const devices = 'devices that were already signed in could not be signed out';
    await end('mark', devices, () => markAccessEnded(userId, env as any));
    await end('session', devices, () => revokeAllUserSessions(userId, env as any, getAuthOptions(env)));
    // otta:begin oauth-server
    await end('connected_app', 'connected apps could not be disconnected', () =>
        oauthServer.revokeAllForUser(env, userId, `password-${via}`),
    );
    // otta:end oauth-server
    // otta:begin apikeys
    if (via === 'reset') {
        await end('api_key', 'your API keys could not be revoked', () =>
            apiKeys.revokeAllForUser(env, { appId: getOttabaseConfig(env).appId, userId }),
        );
    }
    // otta:end apikeys
    return failed.size ? [...failed].join(', and ') : null;
}

/** A passkey's name is the person's own words, or those of whoever added it. */
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** The people someone added are named in the mail after a reset when it was within these days, or is still open. */
const RECENT_INVITE_DAYS = 30;
/** No list in that mail is longer than this; the rest is counted. */
const MAIL_LIST_MAX = 20;

const millis = (value: unknown) => (value instanceof Date ? value.getTime() : Number(value));
const longDate = (value: unknown) =>
    new Date(millis(value)).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** One list of the mail: its first items as `<li>`, and how many there are in all. */
interface MailList {
    items: string[];
    total: number;
}
const NOTHING: MailList = { items: [], total: 0 };
const listed = ({ items, total }: MailList) =>
    total > items.length ? [...items, `<li>and ${total - items.length} more</li>`].join('') : items.join('');

/**
 * The people this account invited or added, for the mail after a reset. The invitations that are still open come
 * first, whatever their age: one to a stranger's address is a way back in. Then the people added lately. Never more
 * rows than the mail shows are read, and the names are looked up for those alone.
 */
async function invitedBy(userId: string): Promise<MailList> {
    const since = Date.now() - RECENT_INVITE_DAYS * 24 * 60 * 60 * 1000;
    const newest = { orderBy: 'invitedAt', orderDirection: 'desc' as const, limit: MAIL_LIST_MAX };
    const open = { invitedBy: userId, status: 'invited' };
    // Their own place in their own organization is not an invitation
    const added = {
        invitedBy: userId,
        status: { $ne: 'invited' },
        userId: { $ne: userId },
        invitedAt: { $gte: since },
    };
    const [openRows, addedRows, openTotal, addedTotal] = await Promise.all([
        OrganizationMember.where(open, newest) as Promise<OrganizationMember[]>,
        OrganizationMember.where(added, newest) as Promise<OrganizationMember[]>,
        OrganizationMember.count(open),
        OrganizationMember.count(added),
    ]);
    const rows = [...openRows, ...addedRows].slice(0, MAIL_LIST_MAX).map((row) => ({
        userId: (row.get('userId') as string | null) ?? null,
        email: (row.get('invitedEmail') as string | null) ?? null,
        organizationId: String(row.get('organizationId')),
        open: row.get('status') === 'invited',
        at: millis(row.get('invitedAt')) || 0,
    }));
    if (rows.length === 0) return NOTHING;
    const ids = (values: Array<string | null>) => [...new Set(values.filter((value): value is string => !!value))];
    const people = ids(rows.map((row) => row.userId));
    const [users, organizations] = await Promise.all([
        people.length ? (User.where({ id: { $in: people } }) as Promise<User[]>) : [],
        Organization.where({ id: { $in: ids(rows.map((row) => row.organizationId)) } }) as Promise<Organization[]>,
    ]);
    const emailOf = new Map(users.map((person) => [String(person.get('id')), String(person.get('email') ?? '')]));
    const nameOf = new Map(organizations.map((org) => [String(org.get('id')), String(org.get('name') ?? '')]));
    return {
        total: openTotal + addedTotal,
        items: rows.map((row) => {
            const who = escapeHtml(row.email || emailOf.get(row.userId ?? '') || 'Someone');
            const where = escapeHtml(nameOf.get(row.organizationId) || 'an organization');
            const when = row.at ? ` on ${longDate(row.at)}` : '';
            return row.open
                ? `<li>${who}, invited to ${where}${when}, has not joined yet</li>`
                : `<li>${who}, added to ${where}${when}</li>`;
        }),
    };
}

// otta:begin apikeys
/** The organization keys made from this account that still work, for the mail after a reset. */
async function organizationKeysMadeBy(userId: string, env: CloudflareEnv): Promise<MailList> {
    const keys = await apiKeys.listOrganizationKeysMadeBy(env, { appId: getOttabaseConfig(env).appId, userId });
    if (keys.length === 0) return NOTHING;
    const shown = keys.slice(0, MAIL_LIST_MAX);
    const organizations = (await Organization.where({
        id: { $in: [...new Set(shown.map((key) => key.organizationId ?? ''))] },
    })) as Organization[];
    const nameOf = new Map(organizations.map((org) => [String(org.get('id')), String(org.get('name') ?? '')]));
    return {
        total: keys.length,
        items: shown.map(
            (key) =>
                `<li>Key "${escapeHtml(key.name)}" (${escapeHtml(key.prefix)}) of ${escapeHtml(
                    nameOf.get(key.organizationId ?? '') || 'an organization',
                )}, made ${longDate(key.createdAt)}</li>`,
        ),
    };
}
// otta:end apikeys

/**
 * After a password reset: mail the owner what a reset leaves in place, so that anything a stranger set up is seen.
 * - The passkeys and the authenticator app: a reset keeps them, else whoever reads the mailbox could get past
 *   two-factor.
 * - The people this account invited or added lately: an invitation to a stranger's address is a way back in.
 * - The organization keys made from this account: they belong to the organization, so the reset does not revoke them.
 * Each list is read on its own: one that cannot be read is said to be missing, and the others are still sent. Nothing
 * to mail without any of these. Best-effort: the reset is done, and a mail that fails is logged.
 */
async function mailWhatAResetLeaves(user: User, email: string, request: Request, env: CloudflareEnv): Promise<void> {
    try {
        const userId = String(user.get('id'));
        let unread = false;
        const read = async (what: string, list: () => Promise<MailList>): Promise<MailList> => {
            try {
                return await list();
            } catch (error) {
                logAuthFailure(`auth_reset_mail_${what}_unread`, error);
                unread = true;
                return NOTHING;
            }
        };
        const factors = await read('factors', async () => {
            const rows = (await Authenticator.listForUser(userId)).filter((row) => row.confirmedAt != null);
            return {
                total: rows.length,
                items: rows.slice(0, MAIL_LIST_MAX).map((row) => {
                    const what =
                        row.kind === 'passkey' ? `Passkey "${escapeHtml(row.name ?? 'Passkey')}"` : 'Authenticator app';
                    return `<li>${what}, added ${longDate(row.confirmedAt)}</li>`;
                }),
            };
        });
        const invites = await read('invitations', () => invitedBy(userId));
        let keys = NOTHING;
        // otta:begin apikeys
        keys = await read('keys', () => organizationKeysMadeBy(userId, env));
        // otta:end apikeys
        if (factors.total + invites.total + keys.total === 0 && !unread) return;
        const { mailer, from } = await resolveMailer(env);
        if (!mailer) return;
        const securityUrl = new URL('/security', env.AUTH_URL || request.url);
        const parts = ['<p>Your account has a new password.</p>'];
        if (factors.total) {
            parts.push(
                `<p>These were added before it, and still work:</p>
<ul>${listed(factors)}</ul>
<p>If you do not recognize one, remove it on your <a href="${securityUrl.toString()}">security page</a>. If it keeps you from signing in, contact the people who run this app.</p>`,
            );
        }
        if (invites.total) {
            parts.push(
                `<p>You invited or added these people in the last ${RECENT_INVITE_DAYS} days, or their invitation is still open:</p>
<ul>${listed(invites)}</ul>
<p>If you do not recognize one, remove them from that organization.</p>`,
            );
        }
        if (keys.total) {
            parts.push(
                `<p>These keys of an organization were made from your account, and still work:</p>
<ul>${listed(keys)}</ul>
<p>If you do not recognize one, revoke it.</p>`,
            );
        }
        if (unread) {
            parts.push(
                `<p>A part of this could not be read just now. Look at your <a href="${securityUrl.toString()}">security page</a>, and at the members and the keys of your organizations, yourself.</p>`,
            );
        }
        registerAppEmailTemplates();
        const sent = await sendTemplatedEmail(mailer, {
            from,
            to: email,
            template: 'minimalist',
            subject: 'Your password was reset',
            variables: {
                subject: 'Your password was reset',
                header: 'Your password was reset',
                body: parts.join('\n'),
                footer: `<p>If you did not reset your password, someone else can read your email.</p>`,
            },
        });
        if (!sent.success) logMailRefused('remaining-factors', sent);
    } catch (error) {
        logAuthFailure('auth_remaining_factors_mail_failed', error);
    }
}

/** 503 for a session that could not be stored after the work before it went through; the message says so. */
function signInUnavailable(message: string): Response {
    return errorResponse(message, 503, { code: 'SIGN_IN_UNAVAILABLE', exposure: 'public' });
}

// One mail per address per minute for the forms that mail whoever is named in them (magic link,
// password reset, verification resend), checked after Turnstile. During the cooldown the route
// answers exactly as if it had sent, so a repeat reveals nothing. A row in `verification_tokens`,
// not a KV key: anyone can start one, and sign-ins need the day's KV writes. The row holds a hash,
// never the address.
const MAIL_COOLDOWN_MS = 60_000;
const MAIL_COOLDOWN_PREFIX = 'mail-cooldown';

type MailCooldownKind = 'magic-link' | 'password-reset' | 'verify-resend';

async function mailCooldownIdentifier(kind: MailCooldownKind, email: string): Promise<string> {
    return `${MAIL_COOLDOWN_PREFIX}:${kind}:${await hashToken(normalizeEmail(email))}`;
}

async function isMailCoolingDown(env: CloudflareEnv, kind: MailCooldownKind, email: string): Promise<boolean> {
    if (!env.OBCF_D1) return false;
    try {
        registerConnection('default', createD1Driver(env.OBCF_D1));
        return (await VerificationToken.countLiveByIdentifier(await mailCooldownIdentifier(kind, email))) > 0;
    } catch {
        return false; // An optimization, never the gate: a failed read lets the mail through.
    }
}

async function startMailCooldown(env: CloudflareEnv, kind: MailCooldownKind, email: string): Promise<void> {
    if (!env.OBCF_D1) return;
    const identifier = await mailCooldownIdentifier(kind, email);
    try {
        registerConnection('default', createD1Driver(env.OBCF_D1));
        // Sweeps every cooldown that is over, so rows for one-off addresses do not pile up.
        await VerificationToken.recordAttempts(
            [{ identifier, expires: Date.now() + MAIL_COOLDOWN_MS }],
            MAIL_COOLDOWN_PREFIX,
        );
    } catch (error) {
        // The query error repeats its parameters. The hash in them could be matched against a list of
        // addresses, so it stays out of the log.
        const { name, message } = redactErrorForLog(error);
        console.error(
            JSON.stringify({
                event: 'auth_mail_cooldown_write_failed',
                error: { name, message: message.split(identifier).join('[address]') },
            }),
        );
    }
}

export function handleAuthConfig(context: AuthRouteContext): Response {
    const { env, withAuthCors } = context;
    const config = getLoginConfig(env as any);
    const response = jsonResponse(
        {
            ...config,
            // The password form follows the same answer as the routes behind it (env var, else config file).
            showCredentials: config.showCredentials && getAuthOptions(env).disableCredentials !== true,
            authSecretConfigured: !!env.AUTH_SECRET,
            // A domain over https, or localhost: browsers refuse passkeys at an IP address.
            passkeys: passkeysAvailable(env as any),
        },
        200,
    );
    return withAuthCors(response);
}

export async function handleVerifyEmailResend(context: AuthRouteContext): Promise<Response> {
    const { request, env, withAuthCors } = context;
    const ip = getClientIpAddress(request);
    const rateLimit = await enforceRateLimit(request, env, `auth:verify-resend:${ip}`);
    if (rateLimit) return withAuthCors(rateLimit);

    // The profile page resends for a signed-in user and renders no widget: only anonymous callers
    // (the register page's resend) are checked.
    const session = await getSession(request, env as any, getAuthOptions(env));
    if (!session) {
        const denied = await requireHuman(request, env, {
            action: TURNSTILE_ACTIONS.verifyResend,
            unreachable: 'refuse',
        });
        if (denied) return withAuthCors(denied);
    }

    if (!env.OBCF_D1) {
        return withAuthCors(
            errorResponse('D1 database binding not configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const body = await readJson<{ email?: string }>(request);
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';

    if (!email || !isEmail(email)) {
        return withAuthCors(
            errorResponse('Valid email is required', 400, {
                code: 'VALIDATION_ERROR',
            }),
        );
    }

    // The mail check comes before the address is looked up, so every valid address gets the same answer.
    const { mailer, from } = await resolveMailer(env);
    if (!mailer) {
        return withAuthCors(
            errorResponse('No email provider configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    if (await isMailCoolingDown(env, 'verify-resend', email)) {
        return withAuthCors(jsonResponse({ success: true, sent: true }));
    }

    // Nothing to send for an unknown or verified address, but the cooldown starts all the same, so
    // a repeat takes the same short path whatever the address.
    const user = await User.first({ email });
    if (!user || user.get('emailVerified')) {
        await startMailCooldown(env, 'verify-resend', email);
        return withAuthCors(jsonResponse({ success: true, sent: true }));
    }

    registerAppEmailTemplates();
    const identifier = `verify:${email}`;
    const { token } = await createVerificationToken(env, identifier, 24 * 60 * 60);

    const verifyUrl = new URL(env.AUTH_URL || request.url);
    verifyUrl.pathname = '/api/auth/verify-email';
    verifyUrl.searchParams.set('token', token);
    verifyUrl.searchParams.set('email', email);

    const sent = await sendTemplatedEmail(mailer, {
        from,
        to: email,
        template: 'minimalist',
        subject: 'Verify your email',
        variables: {
            subject: 'Verify your email',
            header: 'Verify your email',
            body: `<p>Verify this address to finish making your account.</p>
<p><a href="${verifyUrl.toString()}">Verify email</a></p>
<p>If you did not ask for an account, ignore this email. Nothing happens without the link.</p>`,
            footer: `<p>The link works for 24 hours.</p>`,
        },
    });
    // Logged only: the answer and the cooldown stay the same for every address (no enumeration).
    if (!sent.success) logMailRefused('verify-resend', sent);
    await startMailCooldown(env, 'verify-resend', email);

    return withAuthCors(jsonResponse({ success: true, sent: true }));
}

export async function handleVerifyEmail(context: AuthRouteContext): Promise<Response> {
    const { request, env, url, withAuthCors } = context;

    if (!env.OBCF_D1) {
        return withAuthCors(
            errorResponse('D1 database binding not configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const token = url.searchParams.get('token') || '';
    const email = normalizeEmail(url.searchParams.get('email') || '');

    if (!token || !email) {
        return withAuthCors(
            errorResponse('Invalid verification link', 400, {
                code: 'INVALID_TOKEN',
            }),
        );
    }

    const identifier = `verify:${email}`;
    const tokenHash = await hashToken(token);
    // Atomic single-use consume (tokens are stored hashed).
    const verification = await VerificationToken.consumeByIdentifierAndToken(identifier, tokenHash);
    if (!verification) {
        return withAuthCors(
            errorResponse('Verification token is invalid or expired', 400, {
                code: 'INVALID_TOKEN',
            }),
        );
    }

    const expiresAt = Number(verification.get('expires'));
    if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
        return withAuthCors(
            errorResponse('Verification token is invalid or expired', 400, {
                code: 'TOKEN_EXPIRED',
            }),
        );
    }

    const user = await User.first({ email });
    // Only the first verification counts: a second link (sign-up's and a resent one, or a magic
    // link in between) keeps the original time and tells the bus nothing new.
    if (user && !user.get('emailVerified')) {
        const at = Date.now();
        const userId = user.get('id') as string;
        // This field only: a whole row read before a password reset would put the old password back
        await User.update(userId, { emailVerified: at });
        // Reflect verification in any session that was already open before verifying.
        await bumpProfileVersion(env, userId);
        await emitAccountEvent(env, 'user.verified', { userId, email, at });
    }

    const accept = request.headers.get('Accept') || '';
    if (accept.includes('text/html')) {
        const redirectUrl = env.AUTH_URL || new URL(request.url).origin;
        return Response.redirect(withNotice(`${redirectUrl}/login`, 'email-verified'), 303);
    }

    return withAuthCors(jsonResponse({ success: true }));
}

export async function handlePasswordResetRequest(context: AuthRouteContext): Promise<Response> {
    const { request, env, withAuthCors } = context;
    const ip = getClientIpAddress(request);
    const denied = await guardPublicForm(request, env, {
        action: TURNSTILE_ACTIONS.passwordReset,
        key: `auth:password-reset:${ip}`,
        unreachable: 'refuse',
    });
    if (denied) return withAuthCors(denied);

    if (!env.OBCF_D1) {
        return withAuthCors(
            errorResponse('D1 database binding not configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const body = await readJson<{ email?: string }>(request);
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';

    if (!email || !isEmail(email)) {
        return withAuthCors(
            errorResponse('Valid email is required', 400, {
                code: 'VALIDATION_ERROR',
            }),
        );
    }

    // The mail check comes before the address is looked up, so every valid address gets the same answer.
    const { mailer, from } = await resolveMailer(env);
    if (!mailer) {
        return withAuthCors(
            errorResponse('No email provider configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    if (await isMailCoolingDown(env, 'password-reset', email)) {
        return withAuthCors(jsonResponse({ success: true, sent: true }));
    }

    // Nothing to send for an unknown address, but the cooldown starts all the same, so a repeat
    // takes the same short path whatever the address.
    const user = await User.first({ email });
    if (!user) {
        await startMailCooldown(env, 'password-reset', email);
        return withAuthCors(jsonResponse({ success: true, sent: true }));
    }

    registerAppEmailTemplates();
    const identifier = `reset:${email}`;
    const { token } = await createVerificationToken(env, identifier, 60 * 60);

    const resetUrl = new URL(env.AUTH_URL || request.url);
    resetUrl.pathname = '/reset-password';
    resetUrl.searchParams.set('token', token);
    resetUrl.searchParams.set('email', email);

    const sent = await sendTemplatedEmail(mailer, {
        from,
        to: email,
        template: 'minimalist',
        subject: 'Reset your password',
        variables: {
            subject: 'Reset your password',
            header: 'Reset your password',
            body: `<p>We received a request to reset your password.</p>
<p><a href="${resetUrl.toString()}">Reset password</a></p>
<p>If you did not request a password reset, you can ignore this email.</p>`,
            footer: `<p>This link expires in 60 minutes.</p>`,
        },
    });
    // Logged only: the answer and the cooldown stay the same for every address (no enumeration).
    if (!sent.success) logMailRefused('password-reset', sent);
    await startMailCooldown(env, 'password-reset', email);

    return withAuthCors(jsonResponse({ success: true, sent: true }));
}

export async function handlePasswordResetConfirm(context: AuthRouteContext): Promise<Response> {
    const { request, env, withAuthCors } = context;
    const ip = getClientIpAddress(request);
    const rateLimit = await enforceRateLimit(request, env, `auth:password-reset-confirm:${ip}`);
    if (rateLimit) return withAuthCors(rateLimit);

    if (!env.OBCF_D1) {
        return withAuthCors(
            errorResponse('D1 database binding not configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const body = await readJson<{ email?: string; token?: string; password?: string }>(request);
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const token = typeof body.token === 'string' ? body.token : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const fieldErrors: Record<string, string[]> = {};

    if (!email || !isEmail(email)) {
        fieldErrors.email = ['Valid email is required'];
    }
    if (!token) {
        fieldErrors.token = ['Reset token is required'];
    }
    if (!password) {
        fieldErrors.password = ['Password is required'];
    } else if (!isStrongPassword(password)) {
        fieldErrors.password = [
            'Password must be at least 8 characters and include uppercase, lowercase, number, and symbol',
        ];
    }

    if (Object.keys(fieldErrors).length > 0) {
        return withAuthCors(
            errorResponse('Validation failed', 400, {
                code: 'VALIDATION_ERROR',
                fieldErrors,
            }),
        );
    }

    const identifier = `reset:${email}`;
    const tokenHash = await hashToken(token);
    // Atomic single-use consume (tokens are stored hashed).
    const verification = await VerificationToken.consumeByIdentifierAndToken(identifier, tokenHash);
    if (!verification) {
        return withAuthCors(
            errorResponse('Reset token is invalid or expired', 400, {
                code: 'INVALID_TOKEN',
            }),
        );
    }

    const expiresAt = Number(verification.get('expires'));
    if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
        return withAuthCors(
            errorResponse('Reset token is invalid or expired', 400, {
                code: 'TOKEN_EXPIRED',
            }),
        );
    }

    const user = await User.first({ email });
    if (!user) {
        return withAuthCors(
            errorResponse('User not found', 404, {
                code: 'NOT_FOUND',
            }),
        );
    }

    // This field only: the row was read before the hashing, and saving all of it would undo what changed meanwhile
    await User.update(String(user.get('id')), { passwordHash: await hashPassword(password) });

    // This is the exact scenario revocation exists for, so a failure must surface (fail loud)
    // rather than return success while whoever had the old password keeps a way in.
    const stillOpen = await endOldAccess(String(user.get('id')), env, 'reset');

    // Wrong guesses may have locked sign-in: the new password must work now, also when a step above
    // failed. The clear never throws; a failure is logged inside it and only means waiting out the window.
    await clearPasswordAttempts(email);
    await mailWhatAResetLeaves(user, email, request, env);

    if (stillOpen) {
        return withAuthCors(
            errorResponse(
                `Your password was reset, but ${stillOpen}. Please ask for a new reset link later to finish this.`,
                500,
                { code: 'REVOCATION_FAILED', exposure: 'public' },
            ),
        );
    }

    await recordAudit(env, request, {
        userId: String(user.get('id')),
        userEmail: email,
        action: 'password_reset',
        resourceType: 'auth',
        resourceId: String(user.get('id')),
        status: 'success',
    });
    return withAuthCors(jsonResponse({ success: true }));
}

export async function handlePasswordChange(context: AuthRouteContext): Promise<Response> {
    const { request, env, withAuthCors } = context;
    const ip = getClientIpAddress(request);
    const rateLimit = await enforceRateLimit(request, env, `auth:password-change:${ip}`);
    if (rateLimit) return withAuthCors(rateLimit);

    if (!env.OBCF_D1) {
        return withAuthCors(
            errorResponse('D1 database binding not configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    const session = await getSession(request, env as any, getAuthOptions(env));
    const userId = session?.user?.id;
    if (!userId) {
        return withAuthCors(errorResponse('Unauthorized', 401, { code: 'UNAUTHORIZED' }));
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const body = await readJson<{ currentPassword?: string; newPassword?: string }>(request);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    const fieldErrors: Record<string, string[]> = {};

    if (!currentPassword) {
        fieldErrors.currentPassword = ['Current password is required'];
    }
    if (!newPassword) {
        fieldErrors.newPassword = ['New password is required'];
    } else if (!isStrongPassword(newPassword)) {
        fieldErrors.newPassword = [
            'Password must be at least 8 characters and include uppercase, lowercase, number, and symbol',
        ];
    }

    if (Object.keys(fieldErrors).length > 0) {
        return withAuthCors(
            errorResponse('Validation failed', 400, {
                code: 'VALIDATION_ERROR',
                fieldErrors,
            }),
        );
    }

    const user = await User.find(userId);
    if (!user) {
        return withAuthCors(errorResponse('User not found', 404, { code: 'NOT_FOUND' }));
    }

    const existingHash = user.get('passwordHash');
    if (!existingHash || typeof existingHash !== 'string') {
        return withAuthCors(
            errorResponse('Password change is not available for this account', 400, {
                code: 'PASSWORD_CHANGE_UNAVAILABLE',
            }),
        );
    }

    // A stolen session must not get unlimited guesses at the password either. Its own scope, so a
    // stranger failing sign-ins against this address cannot stop the owner changing it.
    if (await passwordAttemptRefused(userId, 'change')) {
        return withAuthCors(
            errorResponse('Too many password tries. Wait a while and try again.', 429, { code: 'TOO_MANY_ATTEMPTS' }),
        );
    }

    const isCurrentValid = await verifyPassword(currentPassword, existingHash);
    if (!isCurrentValid) {
        return withAuthCors(
            errorResponse('Current password is incorrect', 400, {
                code: 'INVALID_CURRENT_PASSWORD',
                fieldErrors: {
                    currentPassword: ['Current password is incorrect'],
                },
            }),
        );
    }
    // Never throws, as at the reset: a failed clear is logged and the change goes on.
    await clearPasswordAttempts(userId, 'change');

    const isSamePassword = await verifyPassword(newPassword, existingHash);
    if (isSamePassword) {
        return withAuthCors(
            errorResponse('New password must be different from current password', 400, {
                code: 'PASSWORD_UNCHANGED',
                fieldErrors: {
                    newPassword: ['New password must be different from current password'],
                },
            }),
        );
    }

    const passwordHash = await hashPassword(newPassword);
    const overtaken = () =>
        withAuthCors(
            errorResponse('Your password was changed somewhere else meanwhile. Sign in with the new one.', 409, {
                code: 'PASSWORD_CHANGED_MEANWHILE',
                exposure: 'public',
            }),
        );
    try {
        // Only over the password that was checked above: a reset that finished meanwhile is the owner taking the
        // account back, and must not be undone by whoever knew the old one.
        await User.updateConstrained(userId, { passwordHash }, { where: {}, expected: { passwordHash: existingHash } });
    } catch (error) {
        if (!(error instanceof ConcurrentMutationError)) throw error;
        return overtaken();
    }

    // Every existing session (including any stolen ones) and every connected app. This is
    // security-critical, so a failure must surface rather than silently leave a way in.
    const stillOpen = await endOldAccess(userId, env, 'change');
    const notFinished = () =>
        errorResponse(
            `Your password was changed, but ${stillOpen}. Please change your password again later to finish this.`,
            500,
            { code: 'REVOCATION_FAILED', exposure: 'public' },
        );

    // Re-issue a session for THIS device so the user stays signed in. The reissued session
    // is created after the revocation marker, so it survives while all prior sessions die. It
    // keeps the old session's sign-in time and method: knowing the password is not a fresh
    // sign-in, so it must not reopen the 15-minute window for changing sign-in factors.
    const previous = await readSessionIdentity(request, env as any);
    const emailVerifiedRaw = user.get('emailVerified');
    let cookie: string;
    try {
        ({ cookie } = await createSessionCookieForUser(
            {
                id: userId,
                email: String(user.get('email')),
                name: (user.get('name') as string | null) ?? null,
                image: User.imageUrl(user.toJson()),
                emailVerified: emailVerifiedRaw ? new Date(emailVerifiedRaw as any).getTime() : null,
                authAt: previous?.userId === userId ? previous.authAt : null,
                signInMethod: previous?.userId === userId ? previous.signInMethod : null,
            },
            env as any,
            request,
            getAuthOptions(env),
        ));
    } catch (error) {
        if (!(error instanceof SignInUnavailableError)) throw error;
        if (stillOpen) return withAuthCors(notFinished());
        return withAuthCors(
            signInUnavailable('Your password was changed, but you were signed out. Please sign in again later.'),
        );
    }

    // A reset right after our own write ended every session, and this one is newer: it is not handed out
    if ((await User.find(userId))?.get('passwordHash') !== passwordHash) return overtaken();

    // This device keeps its new session either way: the person proved the password, and has to be able to try again
    const response = stillOpen ? notFinished() : jsonResponse({ success: true });
    response.headers.append('Set-Cookie', cookie);
    return withAuthCors(response);
}

export async function handleUserProfile(context: AuthRouteContext): Promise<Response> {
    const { request, env, withAuthCors } = context;

    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    const session = await getSession(request, env as any, getAuthOptions(env));
    const userId = session?.user?.id;

    if (!userId) {
        return errorResponse('Unauthorized', 401, { code: 'UNAUTHORIZED' });
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    if (request.method === 'GET') {
        const user = await User.find(userId);
        if (!user) {
            return errorResponse('User not found', 404, { code: 'NOT_FOUND' });
        }
        // `image` is the picture to show: the uploaded avatar, else the provider's.
        const json = user.toJson();
        const userJson = { ...json, image: User.imageUrl(json) };
        const linkedAccounts = await getUserLinkedAccounts(userId);
        return jsonResponse({ ...userJson, linkedAccounts }, 200);
    }

    if (request.method === 'PATCH') {
        const body = await readJson<{
            name?: string;
            timezone?: string | null;
            locale?: string | null;
            activeOrganizationId?: string | null;
        }>(request);

        const updates: Record<string, any> = {};
        const fieldErrors: Record<string, string[]> = {};

        if (body.name !== undefined) {
            const name = typeof body.name === 'string' ? body.name.trim() : '';
            if (!name) {
                fieldErrors.name = ['Name is required'];
            } else if (name.length < 2) {
                fieldErrors.name = ['Name must be at least 2 characters'];
            } else {
                updates.name = name;
            }
        }

        // The avatar is not a field here: PUT /api/users/me/avatar stores the file and sets it.

        // Timezone and locale are validated with Intl and stored in their canonical spelling.
        // `null` or '' clears the preference (the app falls back to the request/device defaults).
        if (body.timezone !== undefined) {
            const raw = typeof body.timezone === 'string' ? body.timezone.trim() : '';
            if (!raw) updates.timezone = null;
            else {
                const zone = canonicalTimezone(raw);
                if (!zone) fieldErrors.timezone = ['Unknown timezone. Use an IANA name such as Europe/Paris.'];
                else updates.timezone = zone;
            }
        }

        if (body.locale !== undefined) {
            const raw = typeof body.locale === 'string' ? body.locale.trim() : '';
            if (!raw) updates.locale = null;
            else {
                const locale = canonicalLocale(raw);
                const language = locale?.split('-')[0].toLowerCase();
                if (!locale) fieldErrors.locale = ['Unknown locale. Use a BCP 47 tag such as en-GB.'];
                else if (!(SUPPORTED_LANGUAGES as readonly string[]).includes(language ?? '')) {
                    fieldErrors.locale = [
                        `Language "${language}" is not available. Choose one of: ${SUPPORTED_LANGUAGES.join(', ')}.`,
                    ];
                } else updates.locale = locale;
            }
        }

        // Persist the user's active organization (cross-device). Membership is validated
        // server-side so a client can only point at an org it actually belongs to.
        if (body.activeOrganizationId !== undefined) {
            const requested = body.activeOrganizationId;
            if (requested === null || requested === '') {
                updates.activeOrganizationId = null;
            } else if (typeof requested === 'string') {
                const accessible = await OrganizationMember.organizationIdsForUser(userId);
                if (!accessible.includes(requested)) {
                    fieldErrors.activeOrganizationId = ['You are not a member of that organization'];
                } else {
                    updates.activeOrganizationId = requested;
                }
            } else {
                fieldErrors.activeOrganizationId = ['Invalid organization id'];
            }
        }

        if (Object.keys(fieldErrors).length > 0) {
            return errorResponse('Validation failed', 400, {
                code: 'VALIDATION_ERROR',
                fieldErrors,
            });
        }

        if (Object.keys(updates).length === 0) {
            return errorResponse('No changes provided', 400, {
                code: 'NO_CHANGES',
            });
        }

        const updated = await User.update(userId, updates);

        // Refresh live sessions so the edit is reflected immediately (see bumpProfileVersion).
        await bumpProfileVersion(env, userId);

        const json = updated.toJson();
        const userJson = { ...json, image: User.imageUrl(json) };
        const linkedAccounts = await getUserLinkedAccounts(userId);
        return jsonResponse({ ...userJson, linkedAccounts }, 200);
    }

    return errorResponse('Method not allowed', 405);
}

export async function handleAuthRegister(context: AuthRouteContext): Promise<Response> {
    const { request, env, withAuthCors } = context;

    if (!env.OBCF_D1) {
        return withAuthCors(
            errorResponse('D1 database binding not configured', 500, {
                code: 'CONFIG_ERROR',
            }),
        );
    }

    // The same two answers the sign-in routes get: the env var where set, else the config file.
    const authOptions = getAuthOptions(env);
    if (authOptions.disableCredentials === true) {
        return withAuthCors(
            errorResponse('Credentials registration is disabled', 403, {
                code: 'CREDENTIALS_DISABLED',
            }),
        );
    }

    const ip = getClientIpAddress(request);
    const denied = await guardPublicForm(request, env, {
        action: TURNSTILE_ACTIONS.register,
        key: `auth:register:${ip}`,
        unreachable: 'refuse',
    });
    if (denied) return withAuthCors(denied);

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const body = await readJson<{
        csrfToken?: string;
        email?: string;
        password?: string;
        name?: string;
        referralCode?: string;
        utm_source?: string;
        utm_medium?: string;
        utm_campaign?: string;
        utm_term?: string;
        utm_content?: string;
    }>(request);

    // Register signs the new account in, so it holds the same Origin + CSRF line as sign-in.
    const csrfRejected = await requireCsrf(request, env as any, body.csrfToken);
    if (csrfRejected) return withAuthCors(csrfRejected);

    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    const fieldErrors: Record<string, string[]> = {};

    if (!email) {
        fieldErrors.email = ['Email is required'];
    } else if (!isEmail(email)) {
        fieldErrors.email = ['Invalid email address'];
    }

    if (!password) {
        fieldErrors.password = ['Password is required'];
    } else if (!isStrongPassword(password)) {
        fieldErrors.password = [
            'Password must be at least 8 characters and include uppercase, lowercase, number, and symbol',
        ];
    }

    if (name && name.length < 2) {
        fieldErrors.name = ['Name must be at least 2 characters'];
    }

    if (Object.keys(fieldErrors).length > 0) {
        return withAuthCors(
            errorResponse('Validation failed', 400, {
                code: 'VALIDATION_ERROR',
                fieldErrors,
            }),
        );
    }

    try {
        const existing = await User.first({ email });
        if (existing) {
            return withAuthCors(
                errorResponse('Email already in use', 409, {
                    code: 'EMAIL_EXISTS',
                }),
            );
        }

        const passwordHash = await hashPassword(password);

        // No blank state: the zone comes from Cloudflare's geolocation, the locale from the browser.
        const newUser = await User.create({
            email,
            name: name || null,
            emailVerified: null,
            passwordHash,
            ...requestLocaleDefaults(request, SUPPORTED_LANGUAGES),
        });

        const newUserId = newUser.get('id') as string;

        let organizationId: string | null = null;
        let organizationRole: string | null = null;
        let assignedRole: string | null = null;

        try {
            const provisioned = await provisionDefaultOrganizationForUser({
                user: newUser,
                email,
                name,
                organizationRole: 'owner',
                // The new user owns this brand-new org (organizationRole: 'owner'). Their RBAC role
                // comes from `features.authBehavior.signupRole`: `owner` administers it via /admin/*,
                // `member` only uses it.
                roleFallbacks: signupRoleFallbacks(),
                appId: getOttabaseConfig(env).appId,
            });

            organizationId = provisioned.organizationId;
            organizationRole = provisioned.organizationRole;
            assignedRole = provisioned.assignedRole;
        } catch (error) {
            // A registered account without its active organization + owner grant is not a
            // successful registration. Remove the just-created user and let the client retry
            // after the underlying provisioning problem is fixed.
            try {
                await User.delete(newUserId);
            } catch (rollbackError) {
                logAuthFailure('auth_registration_user_rollback_failed', rollbackError);
            }
            logAuthFailure('auth_registration_workspace_provisioning_failed', error);
            return withAuthCors(
                errorResponse('Account workspace setup could not be completed. Please try again.', 500, {
                    code: 'ACCOUNT_PROVISIONING_FAILED',
                    exposure: 'public',
                }),
            );
        }

        // Announced once the account is whole: a rolled-back one never existed.
        const account = {
            userId: newUserId,
            email,
            name: name || null,
            organizationId,
            method: 'credentials' as const,
            at: Date.now(),
        };
        await emitAccountEvent(env, 'user.created', account);
        await recordSignUp(env, request, account);

        // otta:begin referrals
        let attributionResult;
        if (body.referralCode && getOttabaseConfig(env).features.referrals.enabled) {
            const safeHeaders: Record<string, string> = {};
            for (const h of ['accept', 'accept-language']) {
                const v = request.headers.get(h);
                if (v) safeHeaders[h] = v;
            }
            const country = getRequestCountry(request);
            if (country !== 'unknown') safeHeaders['cf-ipcountry'] = country;
            const hasUtm = body.utm_source || body.utm_medium || body.utm_campaign || body.utm_term || body.utm_content;
            const meta =
                hasUtm || Object.keys(safeHeaders).length > 0
                    ? {
                          utm: hasUtm
                              ? {
                                    source: body.utm_source,
                                    medium: body.utm_medium,
                                    campaign: body.utm_campaign,
                                    term: body.utm_term,
                                    content: body.utm_content,
                                }
                              : undefined,
                          headers: Object.keys(safeHeaders).length > 0 ? safeHeaders : undefined,
                      }
                    : undefined;
            attributionResult = await processReferralAttribution({
                newUserId,
                referralCode: body.referralCode,
                ipAddress: getClientIpAddress(request),
                userAgent: request.headers.get('user-agent') ?? null,
                referer: request.headers.get('referer') ?? null,
                meta: meta ?? null,
            });
        }
        // otta:end referrals

        const requireVerified = authOptions.requireVerifiedEmail === true;
        let verificationSent = false;

        if (requireVerified) {
            const { mailer, from } = await resolveMailer(env);
            if (!mailer) {
                return withAuthCors(
                    errorResponse('Email verification requires a configured email provider', 500, {
                        code: 'CONFIG_ERROR',
                    }),
                );
            }

            registerAppEmailTemplates();
            const identifier = `verify:${email}`;
            const { token } = await createVerificationToken(env, identifier, 24 * 60 * 60);

            const verifyUrl = new URL(env.AUTH_URL || request.url);
            verifyUrl.pathname = '/api/auth/verify-email';
            verifyUrl.searchParams.set('token', token);
            verifyUrl.searchParams.set('email', email);

            const sent = await sendTemplatedEmail(mailer, {
                from,
                to: email,
                template: 'minimalist',
                subject: 'Verify your email',
                variables: {
                    subject: 'Verify your email',
                    header: 'Verify your email',
                    body: `<p>Verify this address to finish making your account.</p>
<p><a href="${verifyUrl.toString()}">Verify email</a></p>
<p>If you did not ask for an account, ignore this email. Nothing happens without the link.</p>`,
                    footer: `<p>The link works for 24 hours.</p>`,
                },
            });
            // The page says the mail went out only when it did (it offers a resend otherwise).
            verificationSent = sent.success;
            if (!sent.success) logMailRefused('verify-signup', sent);
        } else {
            // Public demo: the verification mail doubles as the welcome when one is required.
            await sendDemoWelcomeEmail(env, email);
        }

        const userJson = newUser.toJson();
        delete (userJson as any).passwordHash;
        if (organizationId) {
            (userJson as any).organizationId = organizationId;
            (userJson as any).organizationRole = organizationRole;
            (userJson as any).role = assignedRole;
        }

        // No verification required: sign the account in here, through the same tail as the
        // credentials callback (first-user bootstrap, the sign-in hook, the session cookie).
        let signedIn: Awaited<ReturnType<typeof completeSignIn>> = null;
        if (!requireVerified) {
            try {
                signedIn = await completeSignIn(
                    { id: newUserId, email, name: name || null, image: null, emailVerified: null },
                    env as any,
                    request,
                    getAuthOptions(env, request),
                    { signInMethod: 'register' },
                );
            } catch (error) {
                if (!(error instanceof SignInUnavailableError)) throw error;
                // The account is whole and already announced, so it stays: signing in later finishes it.
                return withAuthCors(
                    signInUnavailable(
                        "Your account was created, but sign-in isn't available right now. Please sign in later.",
                    ),
                );
            }
            if (!signedIn) {
                // The account and its workspace stand; only the session is missing, and signing in retries it.
                return withAuthCors(
                    errorResponse('Your account was created, but signing you in failed. Please sign in.', 500, {
                        code: 'ACCOUNT_PROVISIONING_FAILED',
                        exposure: 'public',
                    }),
                );
            }
        }

        const response = jsonResponse(
            {
                success: true,
                user: userJson,
                session: signedIn?.session ?? null,
                organizationId,
                organizationRole,
                assignedRole,
                requiresEmailVerification: requireVerified,
                verificationSent,
                referralAttribution: attributionResult || null, // otta:only referrals
            },
            200,
            signedIn ? { headers: { 'Set-Cookie': signedIn.cookie } } : {},
        );
        return withAuthCors(response);
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Registration failed';
        if (typeof message === 'string' && message.toLowerCase().includes('unique')) {
            return withAuthCors(errorResponse('Email already in use', 409, { code: 'EMAIL_EXISTS' }));
        }
        logAuthFailure('auth_registration_failed', error);
        return withAuthCors(errorResponse('Registration failed', 500, { code: 'REGISTRATION_FAILED' }));
    }
}

/** A sign-out over the rate limit: this browser is signed out all the same, only KV is left alone. */
async function signOutBrowserOnly(request: Request, env: CloudflareEnv): Promise<Response> {
    const { csrfToken } = await readJson<{ csrfToken?: string }>(request);
    const rejected = await requireCsrf(request, env as any, csrfToken);
    if (rejected) return rejected;
    return jsonResponse({ success: true, revoked: false }, 200, {
        headers: { 'Set-Cookie': buildClearSessionCookie(env as any, request), 'Cache-Control': 'no-store, private' },
    });
}

export async function handleAuthApiRequest(context: AuthRouteContext): Promise<Response> {
    const { request, env, url, withAuthCors } = context;

    if (request.method === 'POST') {
        const ip = getClientIpAddress(request);
        let bucket: string | null = null;

        if (url.pathname.includes('/callback/credentials')) {
            bucket = 'signin';
        } else if (url.pathname.includes('/signin/email')) {
            bucket = 'magiclink';
        } else if (url.pathname.includes('/signout')) {
            bucket = 'signout';
        } else if (url.pathname.includes('/callback/passkey') || url.pathname.includes('/passkey/options')) {
            // Passkey sign-in: a signature, not a guess, but each options call stores a challenge.
            bucket = 'passkey';
        } else if (url.pathname.includes('/two-factor/')) {
            // The second step of a sign-in that already passed the bot check. The package also
            // caps wrong codes per account; this caps them per IP across accounts.
            bucket = 'two-factor';
        }

        if (bucket) {
            const rateLimit = await enforceRateLimit(request, env, `auth:${bucket}:${ip}`);
            if (rateLimit && bucket === 'signout') return withAuthCors(await signOutBrowserOnly(request, env));
            if (rateLimit) return withAuthCors(rateLimit);
        }

        // Turnstile after the rate limit. The login page's one widget (`signin`) covers both
        // methods. Password sign-in lets a Cloudflare outage through (the rate limit still holds),
        // so nobody is locked out; a magic link mails an address, so it refuses.
        if (bucket === 'signin' || bucket === 'magiclink') {
            const denied = await requireHuman(request, env, {
                action: TURNSTILE_ACTIONS.signin,
                unreachable: bucket === 'signin' ? 'allow' : 'refuse',
            });
            if (denied) return withAuthCors(denied);
        }

        if (bucket === 'magiclink') {
            const { email } = await readJson<{ email?: unknown }>(request.clone());
            const address = typeof email === 'string' ? normalizeEmail(email) : '';
            // The package's own success answer, so a repeat inside the cooldown looks sent.
            if (address && (await isMailCoolingDown(env, 'magic-link', address))) {
                return withAuthCors(jsonResponse({ success: true }));
            }
            const response = await handleAuthRequest(request, env as any, getAuthOptions(env, request));
            if (address && response.ok) await startMailCooldown(env, 'magic-link', address);
            return withAuthCors(response);
        }
    }

    const response = await handleAuthRequest(request, env as any, getAuthOptions(env, request));
    return withAuthCors(response);
}
