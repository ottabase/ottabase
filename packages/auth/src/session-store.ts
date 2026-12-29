// ============================================================
// @ottabase/auth - Session Store (signed JWT + KV registry)
// ============================================================
//
// A session is a signed, self-contained JWT cookie holding only the
// user's IDENTITY (sub, jti, email, and small display fields). The
// mutable authorization SNAPSHOT (organization, roles, permissions) is
// stored in a per-session KV "registry" record keyed by the session id
// ("jti"), NOT in the cookie -- so the cookie can never exceed the ~4KB
// browser limit no matter how many permissions a user has, and revoked
// roles do not linger in a signed token for the session's whole lifetime.
//
// Revocation is a deny-list, which is the KV-appropriate primitive under
// eventual consistency:
//
//   - Single sign-out writes a per-session tombstone (`revoked:{jti}`)
//     and drops the registry record.
//   - Bulk revoke (password change/reset) writes a "revoked since <ms>"
//     marker for the user; any session created before it is rejected.
//
// KV takes about a minute to say so everywhere. Each of these therefore
// also writes a mark to D1 (`access-marks.ts`), which every location
// sees at once, and a request that changes something asks it: a session
// that was ended reads for a minute at most, and changes nothing.
//
// The per-session registry record is an allow-list snapshot cache. A
// freshly-issued session may land on a colo that has not yet seen the
// registry write (KV is eventually consistent across colos), so within a
// short issued-at GRACE window a missing registry record is tolerated and
// self-healed from the database instead of bouncing the user back to
// login. Past the grace window a missing record means the session was
// signed out / expired and is rejected.
//
// ============================================================

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { orgKey, userKey } from '@ottabase/cf/cache-keys';
import { createdBeforeAccessEnd, markAccessEnded, markOtherSessionsEnded, markSessionEnded } from './access-marks';
import { hmacSign } from './crypto';
import { describeRequestDevice, type SessionDevice } from './device';
import { registerConnection } from '@ottabase/ottaorm';
import { Authenticator, OrganizationMember, PLATFORM_ADMIN_PERMISSION, User } from '@ottabase/ottaorm/models';
import { redactErrorForLog, ServiceError } from '@ottabase/utils/http-errors';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import { SYSTEM_ORGANIZATION_ID, parseBooleanFlag } from './bootstrap';
import { clearCookie, isHttpsRequest, parseCookies, serializeCookie } from './cookies';
import { signJwt, verifyJwt } from './jwt';
import type { AuthEnv, CreateAuthConfigOptions, Session, SessionTokenPayload, SessionUser } from './types';

export const SESSION_COOKIE_BASE = 'ottabase.session-token';
export const DEFAULT_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/**
 * How long after a session's `iat` a MISSING registry record is tolerated,
 * to absorb KV cross-colo propagation delay (read-your-write is only
 * guaranteed at the writing colo). Kept well under a minute; revocation
 * tombstones are still honored inside this window.
 */
const REGISTRY_GRACE_SECONDS = 120;

const DEV_ENVIRONMENTS = new Set(['development', 'dev', 'test', 'local']);

/** Environments explicitly marked as non-production dev/test. Unset ENVIRONMENT is NOT dev. */
export function isDevEnvironment(env: AuthEnv): boolean {
    return DEV_ENVIRONMENTS.has((env.ENVIRONMENT || '').trim().toLowerCase());
}

/**
 * Whether to treat this deployment as production for COOKIE hardening (Secure +
 * __Host- prefix). Only an explicit non-dev ENVIRONMENT counts, so local dev over
 * plain HTTP (ENVIRONMENT unset) still works. Note this is deliberately the OPPOSITE
 * default from `resolveAuthSecret`, whose secret must fail CLOSED on an unknown env.
 */
export function isProductionCookieEnv(env: AuthEnv): boolean {
    const environment = (env.ENVIRONMENT || '').trim().toLowerCase();
    return environment !== '' && !DEV_ENVIRONMENTS.has(environment);
}

/** In production, force Secure regardless of proxy headers; elsewhere follow the actual scheme. */
export function resolveSecureCookie(env: AuthEnv, request: Request): boolean {
    return isProductionCookieEnv(env) || isHttpsRequest(request);
}

/**
 * An auth cookie's name before any `__Host-`/`__Secure-` prefix: `ottabase.<APP_ID>.<kind>` when APP_ID is set,
 * else `ottabase.<kind>`. Cookies ignore the port, so two apps on one host (every app on 127.0.0.1 in dev) would
 * otherwise overwrite each other's session, CSRF and OAuth-state cookies.
 */
export function authCookieBase(
    env: AuthEnv,
    kind: 'session-token' | 'csrf-token' | 'oauth-state' | 'second-factor',
): string {
    const appId = env.APP_ID?.trim();
    return appId && /^[a-z0-9][a-z0-9-]*$/i.test(appId) ? `ottabase.${appId}.${kind}` : `ottabase.${kind}`;
}

export function resolveSessionCookieName(env: AuthEnv): string {
    const configured = env.AUTH_COOKIE_NAME;
    if (configured) return configured;
    // __Host- pins the cookie to the exact host over HTTPS with Path=/ and no Domain,
    // preventing subdomain cookie-tossing / fixation. Only valid with Secure, so only
    // applied when we know we are production (always-Secure) to avoid breaking dev HTTP.
    return `${isProductionCookieEnv(env) ? '__Host-' : ''}${authCookieBase(env, 'session-token')}`;
}

export function resolveSessionMaxAge(env: AuthEnv, options?: CreateAuthConfigOptions): number {
    if (options?.sessionMaxAge && options.sessionMaxAge > 0) return options.sessionMaxAge;
    const envMaxAge = Number(env.AUTH_SESSION_MAX_AGE);
    if (Number.isFinite(envMaxAge) && envMaxAge > 0) return envMaxAge;
    return DEFAULT_SESSION_MAX_AGE_SECONDS;
}

/**
 * Resolve the HMAC secret used to sign session/CSRF/OAuth-state tokens.
 *
 * Fails CLOSED: the insecure development default is only ever used when ENVIRONMENT
 * is explicitly a known dev value. An unset/unknown ENVIRONMENT is treated as
 * production, so a real deploy that forgets to set AUTH_SECRET throws instead of
 * silently signing every token with a publicly-known constant.
 */
export function resolveAuthSecret(env: AuthEnv): string {
    if (env.AUTH_SECRET) {
        if (env.AUTH_SECRET.length < 16) {
            throw new Error(
                'AUTH_SECRET is too short; use at least 16 characters (32+ recommended, e.g. `openssl rand -base64 32`)',
            );
        }
        return env.AUTH_SECRET;
    }

    // The well-known insecure default is only ever used when BOTH an explicit dev
    // ENVIRONMENT and an explicit opt-in flag are set. This double gate means a deploy
    // that merely declares ENVIRONMENT=development in its wrangler vars (or forgets to set
    // ENVIRONMENT at all) still fails closed instead of silently signing every token with
    // a publicly-known constant.
    const allowInsecure = isDevEnvironment(env) && parseBooleanFlag(env.AUTH_ALLOW_INSECURE_DEV_SECRET);
    if (!allowInsecure) {
        throw new Error(
            'AUTH_SECRET is required (set it via `wrangler secret put AUTH_SECRET`). ' +
                'To use the insecure default locally, set ENVIRONMENT to a dev value AND AUTH_ALLOW_INSECURE_DEV_SECRET=true.',
        );
    }

    console.warn(
        '[auth] AUTH_SECRET is not configured. Using an insecure development default -- never deploy this way.',
    );
    return 'dev-secret-change-in-production';
}

function ensureOrmConnection(env: AuthEnv): void {
    if (!env.OBCF_D1) return;
    registerConnection('default', createD1Driver(env.OBCF_D1));
}

function sessionRegistryKey(userId: string, jti: string): string {
    return userKey('auth', userId, 'sess', jti);
}

function revokedJtiKey(userId: string, jti: string): string {
    return userKey('auth', userId, 'revoked-jti', jti);
}

function revokedSinceKey(userId: string): string {
    return userKey('auth', userId, 'revoked');
}

/**
 * The user's "revoked since" marker in KV. `<ms>`: every session from before that moment is over. `<ms>:<jti>`: every
 * one but that session ("sign out my other sessions"). Null when there is none.
 */
function parseRevokedSince(raw: string | null): { at: number; keep: string | null } | null {
    if (!raw) return null;
    const cut = raw.indexOf(':');
    return cut === -1 ? { at: Number(raw), keep: null } : { at: Number(raw.slice(0, cut)), keep: raw.slice(cut + 1) };
}

function profileVersionKey(userId: string): string {
    return userKey('auth', userId, 'profile', 'version');
}

/** One counter per organization: a bump refreshes every live session working in it. */
function orgVersionKey(organizationId: string): string {
    return orgKey('auth', organizationId, 'version');
}

interface UserContext {
    organizationId: string | null;
    /**
     * That organization's version counter, read as soon as the organization was chosen and before
     * its roles and policy were. A change that lands while they are read leaves the stamp behind,
     * so the next request refreshes instead of keeping what this load missed.
     */
    orgVersion: number;
    roles: string[];
    permissions: string[];
    /** True when a SYSTEM-scoped grant carries platform:admin/'*:*' — the platform-admin flag. */
    platformAdmin: boolean;
    createdAt: number | null;
    name: string | null;
    image: string | null;
    emailVerified: number | null;
    /** The person's formatting preferences, so emails, digests and cron can format without a D1 read. */
    timezone: string | null;
    locale: string | null;
    /** Two-factor is on (an authenticator app or a passkey): password, magic-link and OAuth sign-ins are challenged. */
    twoFactor: boolean;
    /**
     * Epoch ms from which a policy (`secondFactorRequiredFrom`) of the active organization requires
     * two-factor; null when none does.
     */
    twoFactorRequiredFrom: number | null;
}

/** What a snapshot build knows about the session itself (not the person). */
interface SessionAuth {
    /** How the session signed in, from the JWT; handed to the policy hook. */
    signInMethod: string | null;
}

/**
 * The mutable snapshot stored in the KV registry record (kept out of the cookie).
 *
 * Anything that can change WITHOUT re-issuing the cookie belongs here, not on the JWT: the
 * cookie is immutable for the session's lifetime, but the snapshot is re-read from D1 whenever
 * the `profile:version` counter is bumped (see refreshSnapshotIfStale). That is why the mutable
 * display fields (name/image/emailVerified) live here too -- a profile edit bumps the version,
 * so getSession returns the fresh values on the next request instead of the stale JWT copy.
 */
interface RegistrySnapshot {
    /** createdMs -- session creation time in epoch ms (used for bulk-revocation comparison). */
    c: number;
    /** profile version this snapshot reflects. */
    v: number;
    /** organization version (of `organizationId`) this snapshot reflects. */
    ov: number;
    organizationId: string | null;
    roles: string[];
    permissions: string[];
    /** Platform-admin flag (system-scoped grant). Persisted so buildUser can serve it. */
    platformAdmin: boolean;
    createdAt: number | null;
    name: string | null;
    image: string | null;
    emailVerified: number | null;
    timezone: string | null;
    locale: string | null;
    twoFactor: boolean;
    twoFactorRequiredFrom: number | null;
}

/**
 * Two-factor state for the snapshot, for the session's active organization. Every failure (the
 * factor lookup, the policy hook) propagates: a sign-in then fails closed, and a session whose
 * refresh was due is refused as `unavailable` (refreshSnapshotIfStale) rather than served from a
 * snapshot that may miss a new requirement.
 */
async function loadTwoFactorState(
    userId: string,
    organizationId: string | null,
    auth: SessionAuth,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<{ twoFactor: boolean; twoFactorRequiredFrom: number | null }> {
    // Always read fresh, never carried in from an earlier step of a sign-in: a reset that lands in
    // between must show.
    const [twoFactor, requiredFrom] = await Promise.all([
        Authenticator.hasTwoFactor(userId),
        options?.secondFactorRequiredFrom
            ? options.secondFactorRequiredFrom(env, { userId, organizationId, signInMethod: auth.signInMethod })
            : null,
    ]);
    return {
        twoFactor,
        twoFactorRequiredFrom: typeof requiredFrom === 'number' && Number.isFinite(requiredFrom) ? requiredFrom : null,
    };
}

/**
 * The organization a person works in. The org switcher persists their choice via PATCH /api/users/me. Honor it here, but
 * only if they are still an active member of it -- a stale pointer (e.g. to an org they were removed from) must never
 * grant access. Otherwise fall back to the earliest-joined org.
 */
async function activeOrganizationOf(
    userId: string,
    user: { get(key: string): unknown } | null | undefined,
): Promise<string | null> {
    const preferredOrgId = user ? String(user.get('activeOrganizationId') || '') || null : null;
    const memberships = await OrganizationMember.where(
        { userId, status: 'active' },
        { orderBy: 'joinedAt', orderDirection: 'asc' },
    );
    const activeOrgIds = memberships.map((m) => String(m.get('organizationId') || '')).filter(Boolean);
    return preferredOrgId && activeOrgIds.includes(preferredOrgId) ? preferredOrgId : (activeOrgIds[0] ?? null);
}

/** The organization a session issued now would be for: what an `onSignIn` hook needs to say whose sign-in it is. */
export async function sessionOrganizationOf(userId: string, env: AuthEnv): Promise<string | null> {
    ensureOrmConnection(env);
    return activeOrganizationOf(userId, await User.find(userId));
}

async function loadUserContext(
    userId: string,
    auth: SessionAuth,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<UserContext> {
    ensureOrmConnection(env);

    // Every read below propagates its failure. What a failed read would give (no organization, no
    // roles) is not the person's real state, and the snapshot built from it would be stamped as
    // current: a session refresh refuses the request instead ('unavailable'), a sign-in fails.
    //
    // Load the user once up front; reused below for roles/createdAt and for the persisted
    // active organization.
    const user = await User.find(userId);
    let organizationId = await activeOrganizationOf(userId, user);
    const allowNullTenant = parseBooleanFlag(env.ALLOW_NULL_TENANT);
    if (!organizationId && allowNullTenant && env.OBCF_D1) {
        const systemRole = await env.OBCF_D1.prepare(
            `SELECT 1 FROM user_roles WHERE user_id = ? AND organization_id = ? LIMIT 1`,
        )
            .bind(userId, SYSTEM_ORGANIZATION_ID)
            .first<any>();
        if (systemRole) organizationId = SYSTEM_ORGANIZATION_ID;
    }
    const orgVersion = await readOrgVersion(organizationId, env);

    let roles: string[] = [];
    let permissions: string[] = [];
    let platformAdmin = false;
    let createdAt: number | null = null;
    let name: string | null = null;
    let image: string | null = null;
    let emailVerified: number | null = null;
    let timezone: string | null = null;
    let locale: string | null = null;

    if (user) {
        name = (user.get('name') as string | null) ?? null;
        // The uploaded avatar's public URL, else the OAuth provider's picture.
        image = user.imageUrl();
        timezone = (user.get('timezone') as string | null) || null;
        locale = (user.get('locale') as string | null) || null;
        const emailVerifiedRaw = user.get('emailVerified');
        emailVerified =
            emailVerifiedRaw == null
                ? null
                : Number.isFinite(Number(emailVerifiedRaw))
                  ? Number(emailVerifiedRaw)
                  : null;

        const roleNameSet = new Set<string>();
        const permissionSet = new Set<string>();
        // Permissions from SYSTEM-scoped grants only: the platform-admin flag derives from
        // these, so an org-scoped grant (or a role merely NAMED 'owner'/'admin') can never
        // confer platform authority.
        const systemPermissionSet = new Set<string>();
        const collectRoles = (records: any[], isSystemScope: boolean) => {
            for (const role of records) {
                roleNameSet.add(String(role.get('name')));
                const rolePerms = (role as { getPermissions?: () => string[] }).getPermissions?.() ?? [];
                for (const perm of rolePerms) {
                    permissionSet.add(perm);
                    if (isSystemScope) systemPermissionSet.add(perm);
                }
            }
        };

        if (organizationId) {
            const orgRoleRecords = await user.roles({ organizationId });
            collectRoles(orgRoleRecords, organizationId === SYSTEM_ORGANIZATION_ID);
        }

        // Also load system-scope roles (e.g. platform_owner) so that users
        // who hold a system-level grant see the correct permissions in their
        // session, as getRequestContext does on the backend.
        if (organizationId !== SYSTEM_ORGANIZATION_ID) {
            const systemRoleRecords = await user.roles({ organizationId: SYSTEM_ORGANIZATION_ID });
            collectRoles(systemRoleRecords, true);
        }

        roles = [...roleNameSet];
        permissions = [...permissionSet];
        platformAdmin = hasGrantedPermission(systemPermissionSet, PLATFORM_ADMIN_PERMISSION);
        const createdAtRaw = user.get('createdAt');
        if (createdAtRaw) {
            const parsed =
                createdAtRaw instanceof Date ? createdAtRaw.getTime() : new Date(String(createdAtRaw)).getTime();
            createdAt = Number.isFinite(parsed) ? parsed : null;
        }
    }

    return {
        organizationId,
        orgVersion,
        roles,
        permissions,
        platformAdmin,
        createdAt,
        name,
        image,
        emailVerified,
        timezone,
        locale,
        ...(await loadTwoFactorState(userId, organizationId, auth, env, options)),
    };
}

/** A registry snapshot of freshly loaded context. */
function snapshotFrom(context: UserContext, createdMs: number, version: number, orgVersion: number): RegistrySnapshot {
    return {
        c: createdMs,
        v: version,
        ov: orgVersion,
        organizationId: context.organizationId,
        roles: context.roles,
        permissions: context.permissions,
        platformAdmin: context.platformAdmin,
        createdAt: context.createdAt,
        name: context.name,
        image: context.image,
        emailVerified: context.emailVerified,
        timezone: context.timezone,
        locale: context.locale,
        twoFactor: context.twoFactor,
        twoFactorRequiredFrom: context.twoFactorRequiredFrom,
    };
}

/**
 * Identity + display fields for a new session. Authorization data (organization, roles,
 * permissions, platform-admin) is deliberately NOT accepted here: it is always loaded from D1
 * by `loadUserContext`, so no caller can mint a session with a self-declared grant.
 */
export interface CreateSessionInput {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
    emailVerified?: number | null;
    /** Device facts shown on the sessions page; `createSessionCookieForUser` fills them from the request. */
    device?: SessionDevice | null;
    /**
     * When the person proved who they are, epoch ms. Pass `Date.now()` when this session IS a
     * sign-in (an SSO callback, say), or the old session's value when reissuing one (read it with
     * `readSessionIdentity`). Never defaulted: without it the session is not a recent sign-in and
     * cannot change sign-in factors.
     */
    authAt?: number | null;
    /** How the session signed in (`password`, `sso:<connectionId>`...). Stored on the session, immutable. */
    signInMethod?: string | null;
}

export interface CreatedSession {
    token: string;
    jti: string;
    expiresAt: number;
    user: SessionUser;
}

async function readProfileVersion(userId: string, env: AuthEnv): Promise<number> {
    if (!env.OBCF_KV) return 0;
    try {
        const raw = await env.OBCF_KV.get(profileVersionKey(userId));
        const parsed = Number(raw || 0);
        return Number.isFinite(parsed) ? parsed : 0;
    } catch {
        return 0;
    }
}

/** The organization's version counter (0 when never bumped or no organization). */
async function readOrgVersion(organizationId: string | null, env: AuthEnv): Promise<number> {
    if (!env.OBCF_KV || !organizationId) return 0;
    return Number(await env.OBCF_KV.get(orgVersionKey(organizationId))) || 0;
}

/**
 * KV key metadata on the registry record (under 1 KB, returned by `list()` without a get). This
 * is what the sessions page shows: created/expires, device, masked IP, location and a name.
 * Rewrites of the record must carry it along, or `list()` loses the device facts.
 */
export interface SessionMetadata {
    /** createdMs */
    c: number;
    /** expiresMs */
    e: number;
    /** "Chrome on Windows" */
    ua?: string;
    /** masked IP */
    ip?: string;
    /** "City, CC" */
    geo?: string;
    /** user-chosen name */
    n?: string;
}

async function writeRegistrySnapshot(
    userId: string,
    jti: string,
    snapshot: RegistrySnapshot,
    maxAgeSeconds: number,
    env: AuthEnv,
    metadata?: SessionMetadata | null,
): Promise<void> {
    if (!env.OBCF_KV) return;
    await env.OBCF_KV.put(sessionRegistryKey(userId, jti), JSON.stringify(snapshot), {
        expirationTtl: maxAgeSeconds,
        ...(metadata ? { metadata } : {}),
    });
}

/**
 * The sign-in was right, but KV refused to store its session (its daily writes spent, say).
 * Answered 503 `SIGN_IN_UNAVAILABLE`, with a message made for the person signing in.
 */
export class SignInUnavailableError extends ServiceError {
    constructor(internalCause?: unknown) {
        super("Sign-in isn't available right now. Please try again later.", 503, {
            code: 'SIGN_IN_UNAVAILABLE',
            exposure: 'public',
            internalCause,
        });
        this.name = 'SignInUnavailableError';
    }
}

/**
 * Create a new signed session for a user, registering its snapshot in the KV registry.
 *
 * The registry write is REQUIRED and fails loudly: a session whose registry record is
 * missing cannot be validated after the grace window, so silently issuing a cookie
 * whose prerequisite failed to persist would strand the user in a login loop. Throws
 * {@link SignInUnavailableError} when that write is refused twice.
 */
export async function createSessionForUser(
    input: CreateSessionInput,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<CreatedSession> {
    // Fail closed, end-to-end: getSession refuses to trust any token without KV (revocation
    // cannot be checked), so minting a cookie when KV is unbound would strand the user in a
    // login loop (create "succeeds", every subsequent request is unauthenticated). Refuse here
    // instead — the failure is explicit at sign-in rather than a silent logout.
    if (!env.OBCF_KV) {
        throw new Error('Session store (OBCF_KV) is not bound; cannot create a session');
    }

    const signInMethod = input.signInMethod ?? null;
    // The versions are read BEFORE what they stamp: a role, factor or policy change that lands while
    // the context loads leaves the stamp behind it, and the session's next request refreshes.
    const profileVersion = await readProfileVersion(input.id, env);
    const context = await loadUserContext(input.id, { signInMethod }, env, options);
    const orgVersion = context.orgVersion;

    const maxAgeSeconds = resolveSessionMaxAge(env, options);
    const jti = crypto.randomUUID();
    const secret = resolveAuthSecret(env);
    const createdMs = Date.now();

    // The cookie JWT carries only identity + small display fields. Roles/permissions
    // (potentially large / frequently changing) live in the registry snapshot below.
    const payload: SessionTokenPayload = {
        sub: input.id,
        jti,
        email: input.email,
        name: input.name ?? null,
        image: input.image ?? null,
        emailVerified: input.emailVerified ?? null,
        organizationId: context.organizationId,
        createdAt: context.createdAt,
        profileVersion,
        cms: createdMs,
        ...(typeof input.authAt === 'number' && input.authAt > 0 ? { authAt: input.authAt } : {}),
        ...(signInMethod ? { signInMethod } : {}),
    };

    const token = await signJwt(payload, secret, { expiresInSeconds: maxAgeSeconds });
    const expiresAt = createdMs + maxAgeSeconds * 1000;

    const snapshot: RegistrySnapshot = {
        ...snapshotFrom(context, createdMs, profileVersion, orgVersion),
        name: input.name ?? null,
        image: input.image ?? null,
        emailVerified: input.emailVerified ?? null,
    };

    const metadata: SessionMetadata = {
        c: createdMs,
        e: expiresAt,
        ...(input.device?.userAgent ? { ua: input.device.userAgent.slice(0, 80) } : {}),
        ...(input.device?.ip ? { ip: input.device.ip.slice(0, 48) } : {}),
        ...(input.device?.geo ? { geo: input.device.geo.slice(0, 80) } : {}),
    };

    // KV is guaranteed bound by the guard at the top of this function.
    try {
        await writeRegistrySnapshot(input.id, jti, snapshot, maxAgeSeconds, env, metadata);
    } catch (error) {
        // Retry once, then fail the sign-in: fail-closed must be end-to-end.
        try {
            await writeRegistrySnapshot(input.id, jti, snapshot, maxAgeSeconds, env, metadata);
        } catch (retryError) {
            console.error(
                JSON.stringify({ event: 'auth_session_registry_write_failed', error: redactErrorForLog(retryError) }),
            );
            throw new SignInUnavailableError(retryError);
        }
    }

    return {
        token,
        jti,
        expiresAt,
        user: {
            id: input.id,
            email: input.email,
            name: payload.name,
            image: payload.image,
            emailVerified: payload.emailVerified,
            organizationId: context.organizationId,
            roles: context.roles,
            permissions: context.permissions,
            platformAdmin: context.platformAdmin,
            createdAt: context.createdAt,
            ...twoFactorFields(snapshot),
        },
    };
}

export function buildSessionCookie(token: string, env: AuthEnv, request: Request, maxAgeSeconds: number): string {
    return serializeCookie(resolveSessionCookieName(env), token, {
        maxAgeSeconds,
        secure: resolveSecureCookie(env, request),
        sameSite: 'Lax',
        httpOnly: true,
    });
}

export function buildClearSessionCookie(env: AuthEnv, request: Request): string {
    return clearCookie(resolveSessionCookieName(env), { secure: resolveSecureCookie(env, request) });
}

/**
 * Create a session and return the ready-to-use `Set-Cookie` header value.
 * Used both by the normal sign-in handlers and by system-initiated logins
 * (e.g. the first-run platform-owner bootstrap wizard).
 */
export async function createSessionCookieForUser(
    input: CreateSessionInput,
    env: AuthEnv,
    request: Request,
    options?: CreateAuthConfigOptions,
): Promise<{ cookie: string; session: CreatedSession }> {
    const maxAgeSeconds = resolveSessionMaxAge(env, options);
    const session = await createSessionForUser(
        { ...input, device: input.device ?? describeRequestDevice(request) },
        env,
        options,
    );
    return { cookie: buildSessionCookie(session.token, env, request, maxAgeSeconds), session };
}

function parseSnapshot(raw: string | null): RegistrySnapshot | null {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as Partial<RegistrySnapshot>;
        if (typeof parsed !== 'object' || parsed === null) return null;
        return {
            c: Number(parsed.c) || 0,
            v: Number(parsed.v) || 0,
            ov: Number(parsed.ov) || 0,
            organizationId: parsed.organizationId ?? null,
            roles: Array.isArray(parsed.roles) ? parsed.roles : [],
            permissions: Array.isArray(parsed.permissions) ? parsed.permissions : [],
            platformAdmin: parsed.platformAdmin === true,
            createdAt: parsed.createdAt ?? null,
            name: parsed.name ?? null,
            image: parsed.image ?? null,
            emailVerified: parsed.emailVerified ?? null,
            timezone: typeof parsed.timezone === 'string' ? parsed.timezone : null,
            locale: typeof parsed.locale === 'string' ? parsed.locale : null,
            twoFactor: parsed.twoFactor === true,
            twoFactorRequiredFrom:
                typeof parsed.twoFactorRequiredFrom === 'number' ? parsed.twoFactorRequiredFrom : null,
        };
    } catch {
        return null;
    }
}

/**
 * Refresh a stale snapshot from D1 exactly once, rewriting the registry record. Stale means the
 * person's profile version moved (a profile, role or factor change) or their organization's did
 * (a policy change for everyone in it). A refresh that fails answers null: the old snapshot may
 * still carry a revoked role or miss a new two-factor requirement, so the caller refuses the
 * request as `unavailable` instead of serving it. The session itself is kept, and the next request
 * tries again.
 */
async function refreshSnapshotIfStale(
    userId: string,
    jti: string,
    snapshot: RegistrySnapshot,
    versions: { profile: number; org: number },
    auth: SessionAuth,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
    metadata?: SessionMetadata | null,
): Promise<RegistrySnapshot | null> {
    if (!env.OBCF_KV || !env.OBCF_D1) return snapshot;
    if (versions.profile <= snapshot.v && versions.org <= snapshot.ov) return snapshot;

    try {
        const context = await loadUserContext(userId, auth, env, options);
        // A refresh that changed the active organization reflects that organization's version, as
        // read when the organization was chosen.
        const orgVersion = context.organizationId === snapshot.organizationId ? versions.org : context.orgVersion;
        const refreshed: RegistrySnapshot = {
            ...snapshotFrom(context, snapshot.c, versions.profile, orgVersion),
            createdAt: context.createdAt ?? snapshot.createdAt,
        };
        // Rewrite so the version matches and subsequent requests skip the D1 read. The device
        // metadata rides along, or the sessions page would lose it on the first profile edit.
        await writeRegistrySnapshot(userId, jti, refreshed, resolveSessionMaxAge(env, options), env, metadata).catch(
            () => {},
        );
        return refreshed;
    } catch (error) {
        console.warn(
            JSON.stringify({ event: 'auth_session_snapshot_refresh_failed', error: redactErrorForLog(error) }),
        );
        return null;
    }
}

function buildUser(payload: SessionTokenPayload, snapshot: RegistrySnapshot | null): SessionUser {
    // Mutable display fields prefer the snapshot (re-read from D1 on a profile-version bump) over
    // the immutable JWT copy, so a profile edit is reflected on the next getSession without having
    // to re-issue the cookie. Roles/permissions/org already work this way.
    return {
        id: payload.sub,
        email: payload.email,
        name: snapshot?.name ?? payload.name ?? null,
        image: snapshot?.image ?? payload.image ?? null,
        emailVerified: snapshot?.emailVerified ?? payload.emailVerified ?? null,
        organizationId: snapshot?.organizationId ?? payload.organizationId ?? null,
        roles: snapshot?.roles ?? [],
        permissions: snapshot?.permissions ?? [],
        platformAdmin: snapshot?.platformAdmin ?? false,
        createdAt: snapshot?.createdAt ?? payload.createdAt ?? null,
        timezone: snapshot?.timezone ?? null,
        locale: snapshot?.locale ?? null,
        ...twoFactorFields(snapshot),
    };
}

/**
 * True when a policy of the active organization requires two-factor of this person, its date has
 * come, and they have not turned it on. Such a session reaches the auth routes (`/api/auth/*`: the
 * session read, the setup, sign-out) and `/api/users/me` (to switch organization) until they do.
 */
function twoFactorSetupRequired(snapshot: RegistrySnapshot | null, now = Date.now()): boolean {
    return (
        !!snapshot &&
        !snapshot.twoFactor &&
        snapshot.twoFactorRequiredFrom !== null &&
        now >= snapshot.twoFactorRequiredFrom
    );
}

function twoFactorFields(
    snapshot: RegistrySnapshot | null,
): Pick<SessionUser, 'twoFactorEnabled' | 'twoFactorRequiredFrom' | 'twoFactorSetupRequired'> {
    return {
        twoFactorEnabled: snapshot?.twoFactor ?? false,
        twoFactorRequiredFrom: snapshot?.twoFactorRequiredFrom ?? null,
        twoFactorSetupRequired: twoFactorSetupRequired(snapshot),
    };
}

/**
 * The paths a session that still owes two-factor setup may reach: the auth routes, and the
 * person's own record (`/api/users/me`, exactly), where they can switch to an organization that
 * does not require it.
 */
function allowedBeforeTwoFactorSetup(request: Request): boolean {
    try {
        const path = new URL(request.url).pathname;
        return path.startsWith('/api/auth/') || path === '/api/users/me';
    } catch {
        return false;
    }
}

/**
 * Why `getSession` refused a signed, unexpired cookie: `revoked` (signed out from another device,
 * or a password change), `two-factor-setup` (confined until a policy's two-factor is on), or
 * `unavailable` (its snapshot had to be read, after a role, factor or policy change or because a
 * fresh session had none yet, and the read failed). An `unavailable` session is not signed out: answer 503 and let the next request retry.
 */
export type SessionRefusal = 'revoked' | 'two-factor-setup' | 'unavailable';

/** Requests that change nothing: these are answered from KV alone. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** What D1 said about the session of a request that changes something: asked once for each request. */
const markAnswers = new WeakMap<Request, Promise<boolean>>();

/** What `getSession` concluded about each request it saw: a refusal reason, or null. */
const refusals = new WeakMap<Request, SessionRefusal | null>();

/**
 * Why `getSession` refused THIS request's session: a reason, null when it accepted it or refused
 * it for no reason worth telling (no cookie, expired), or undefined when it never saw the request
 * (the caller then probes with `wasSessionRevoked` / `isTwoFactorSetupPending`). Lets a 401
 * handler say why without repeating the KV reads.
 */
export function sessionRefusal(request: Request): SessionRefusal | null | undefined {
    return refusals.get(request);
}

/**
 * Resolve the current session from a request's cookies.
 *
 * Hot path: JWT signature + expiry check, then a single parallel batch of 5 KV reads
 * (bulk-revocation marker, per-session sign-out tombstone, registry snapshot, the
 * profile-version counter and the organization-version counter). No database read unless a
 * version bump flags the snapshot stale, or a freshly-issued session's registry record has not
 * yet propagated (self-healed from D1 within the grace window).
 *
 * A request that changes something (any method but GET, HEAD and OPTIONS) costs one more read, of
 * D1: KV may not have heard yet that the session was ended, and D1 has (`access-marks.ts`).
 */
export async function getSession(
    request: Request,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<Session | null> {
    const { session, refusal } = await resolveSession(request, env, options);
    refusals.set(request, refusal);
    return session;
}

async function resolveSession(
    request: Request,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<{ session: Session | null; refusal: SessionRefusal | null }> {
    const none = { session: null, refusal: null };
    const cookies = parseCookies(request.headers.get('Cookie'));
    const token = cookies[resolveSessionCookieName(env)];
    if (!token) return none;

    let payload: SessionTokenPayload | null;
    try {
        payload = await verifyJwt<SessionTokenPayload>(token, resolveAuthSecret(env));
    } catch {
        return none;
    }
    if (!payload || !payload.sub || !payload.jti) return none;

    // Revocation is enforced via KV and MUST fail closed: without KV we cannot know
    // whether a captured JWT was signed out, so we refuse to trust it.
    if (!env.OBCF_KV) {
        console.error('[auth] OBCF_KV is not bound; refusing to trust session tokens without revocation checks.');
        return none;
    }

    // `cms` is the ms-granular creation time every issued token carries; `iat` is second-
    // granular and too coarse for the revoke-all comparison (a floored second would wrongly
    // reject a session reissued in the same second as a revoke-all -- see revokeAllUserSessions).
    const iatMs = (Number(payload.iat) || 0) * 1000;
    const createdMsClaim = Number(payload.cms) || 0;

    // A cookie issued for longer than sessions may last now is over. Without this, shortening the session length would
    // leave old cookies outliving the revocation markers and version counters that guard them, which are kept for as
    // long as a session may last.
    const createdClaim = createdMsClaim || iatMs;
    if (createdClaim > 0 && Date.now() - createdClaim > resolveSessionMaxAge(env, options) * 1000) return none;
    const auth: SessionAuth = {
        signInMethod: typeof payload.signInMethod === 'string' ? payload.signInMethod : null,
    };
    const issuedOrgId = typeof payload.organizationId === 'string' ? payload.organizationId : null;

    // One parallel batch for the whole hot path: bulk-revocation marker, per-session sign-out
    // tombstone, registry snapshot, the profile-version counter and the version counter of the
    // organization the session was issued in. All keys are known upfront from the verified
    // payload, so this is a single KV round trip.
    let revokedSinceRaw: string | null;
    let tombstoneRaw: string | null;
    let registryRaw: string | null;
    let registryMetadata: SessionMetadata | null;
    let profileVersionRaw: string | null;
    let orgVersionRaw: string | null;
    try {
        const [revokedSince, tombstone, registry, profileVersion, orgVersion] = await Promise.all([
            env.OBCF_KV.get(revokedSinceKey(payload.sub)),
            env.OBCF_KV.get(revokedJtiKey(payload.sub, payload.jti)),
            env.OBCF_KV.getWithMetadata<SessionMetadata>(sessionRegistryKey(payload.sub, payload.jti)),
            env.OBCF_KV.get(profileVersionKey(payload.sub)),
            issuedOrgId ? env.OBCF_KV.get(orgVersionKey(issuedOrgId)) : null,
        ]);
        revokedSinceRaw = revokedSince;
        tombstoneRaw = tombstone;
        registryRaw = registry.value;
        registryMetadata = registry.metadata ?? null;
        profileVersionRaw = profileVersion;
        orgVersionRaw = orgVersion;
    } catch (error) {
        // A transient KV read error must not silently trust the token.
        console.warn(JSON.stringify({ event: 'auth_session_state_read_failed', error: redactErrorForLog(error) }));
        return none;
    }

    // Single sign-out tombstone -- always wins, even inside the grace window.
    if (tombstoneRaw) return { session: null, refusal: 'revoked' };

    const currentVersion = Number(profileVersionRaw || 0) || 0;
    let snapshot = parseSnapshot(registryRaw);

    // Bulk revocation ("revoked since <ms>"): reject any session created before it, but the one it spares.
    const revokedSince = parseRevokedSince(revokedSinceRaw);
    if (revokedSince && revokedSince.keep !== payload.jti) {
        const createdMs = snapshot?.c || createdMsClaim;
        if (Number.isFinite(revokedSince.at) && createdMs > 0 && createdMs < revokedSince.at) {
            return { session: null, refusal: 'revoked' };
        }
    }

    if (snapshot) {
        // The batch read the version of the organization the session was issued in. A session
        // that switched organization since reads its current one's (one more KV read).
        // ponytail: one extra read per request after an org switch, until the next sign-in.
        let orgVersion = Number(orgVersionRaw) || 0;
        if (snapshot.organizationId !== issuedOrgId) {
            try {
                orgVersion = await readOrgVersion(snapshot.organizationId, env);
            } catch (error) {
                console.warn(
                    JSON.stringify({ event: 'auth_session_state_read_failed', error: redactErrorForLog(error) }),
                );
                return none;
            }
        }
        const refreshed = await refreshSnapshotIfStale(
            payload.sub,
            payload.jti,
            snapshot,
            { profile: currentVersion, org: orgVersion },
            auth,
            env,
            options,
            registryMetadata,
        );
        if (!refreshed) return { session: null, refusal: 'unavailable' };
        snapshot = refreshed;
    } else {
        // No registry record. Either (a) freshly issued and not yet propagated across
        // colos / registry write is catching up, or (b) signed out / expired.
        const ageSeconds = iatMs > 0 ? (Date.now() - iatMs) / 1000 : Number.POSITIVE_INFINITY;
        if (ageSeconds > REGISTRY_GRACE_SECONDS) return none;

        // Within grace: self-heal by loading the context from D1 and re-writing the registry
        // record so later requests hit the fast path. Without D1 there is no snapshot to judge
        // the session by (its organization's two-factor policy, its roles), so it is refused.
        if (!env.OBCF_D1) return none;
        try {
            const context = await loadUserContext(payload.sub, auth, env, options);
            const orgVersion = context.organizationId === issuedOrgId ? Number(orgVersionRaw) || 0 : context.orgVersion;
            snapshot = snapshotFrom(context, createdMsClaim || Date.now(), currentVersion, orgVersion);
        } catch (error) {
            console.warn(JSON.stringify({ event: 'auth_session_context_failed', error: redactErrorForLog(error) }));
            // A fresh session whose context could not be read is not ended: refuse this request only.
            return { session: null, refusal: 'unavailable' };
        }
        await writeRegistrySnapshot(payload.sub, payload.jti, snapshot, resolveSessionMaxAge(env, options), env, {
            c: snapshot.c,
            e: Number(payload.exp) * 1000,
        }).catch(() => {});
    }

    // KV said the session lives, and for about a minute after it was ended another location's KV still says so. What
    // changes something asks D1 too. An answer that cannot be had refuses this request only.
    if (!SAFE_METHODS.has(request.method) && env.OBCF_D1) {
        try {
            // Asked once for a request, however many of its handlers look at the session
            let ended = markAnswers.get(request);
            if (!ended) {
                ended = createdBeforeAccessEnd(payload.sub, createdClaim, env, payload.jti).then(async (isOver) => {
                    // Tell this location's KV, so that the next read here agrees and the browser is not sent back
                    // and forth between a page that says "signed out" and one that says "signed in"
                    if (isOver) {
                        await tombstoneSession(payload.sub, payload.jti, env, resolveSessionMaxAge(env, options)).catch(
                            () => undefined,
                        );
                    }
                    return isOver;
                });
                markAnswers.set(request, ended);
            }
            if (await ended) return { session: null, refusal: 'revoked' };
        } catch (error) {
            console.warn(JSON.stringify({ event: 'auth_access_mark_read_failed', error: redactErrorForLog(error) }));
            return { session: null, refusal: 'unavailable' };
        }
    }

    if (twoFactorSetupRequired(snapshot) && !allowedBeforeTwoFactorSetup(request)) {
        return { session: null, refusal: 'two-factor-setup' };
    }

    return { session: { user: buildUser(payload, snapshot), expires: (payload.exp ?? 0) * 1000 }, refusal: null };
}

/**
 * Is this request's session valid but confined until two-factor is on (a policy requires it)?
 * For the code that answers a 401 elsewhere: such a session is not signed out, and the browser
 * should send the person to set it up rather than to the login page.
 */
export async function isTwoFactorSetupPending(
    request: Request,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<boolean> {
    const probe = new Request(new URL('/api/auth/session', request.url), { headers: request.headers });
    const session = await getSession(probe, env, options);
    return session?.user.twoFactorSetupRequired === true;
}

/**
 * Make every live session of a user re-read its snapshot from D1 on its next request (role,
 * profile or factor change). Same key and value the app's own helper writes.
 */
export async function bumpProfileVersion(
    userId: string,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<void> {
    if (!env.OBCF_KV) return;
    await env.OBCF_KV.put(profileVersionKey(userId), String(Date.now()), {
        expirationTtl: resolveSessionMaxAge(env, options),
    });
}

/**
 * Make every live session working in this organization re-read its snapshot on its next request:
 * one KV write for a change that affects all its members (a two-factor policy, say), instead of
 * one profile-version bump per member.
 */
export async function bumpOrganizationVersion(
    organizationId: string,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<void> {
    if (!env.OBCF_KV) return;
    await env.OBCF_KV.put(orgVersionKey(organizationId), String(Date.now()), {
        expirationTtl: resolveSessionMaxAge(env, options),
    });
}

/**
 * Run every step of a revocation, whatever the ones before it did, then fail loudly with the first error: a mark that
 * could not be written must not leave KV unrevoked, nor the other way round.
 */
async function allOrFirstError(steps: Array<() => Promise<unknown>>): Promise<void> {
    let failure: { error: unknown } | null = null;
    for (const step of steps) {
        try {
            await step();
        } catch (error) {
            failure ??= { error };
        }
    }
    if (failure) throw failure.error;
}

/**
 * Revoke a single session (used by normal sign-out). Fails loudly so callers can surface it, but
 * drops the registry snapshot even then: without it a copy of the cookie stops working two minutes
 * after the sign-in, unless it is used before that (the grace window stores the snapshot again).
 * The mark in D1 comes first: from then on the session changes nothing, at any location.
 */
export async function revokeSession(
    userId: string,
    jti: string,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<void> {
    const maxAgeSeconds = resolveSessionMaxAge(env, options);
    await allOrFirstError([
        async () => env.OBCF_D1 && markSessionEnded(userId, jti, env, maxAgeSeconds * 1000),
        () => tombstoneSession(userId, jti, env, maxAgeSeconds),
    ]);
}

/** The KV half of ending one session. */
async function tombstoneSession(userId: string, jti: string, env: AuthEnv, maxAgeSeconds: number): Promise<void> {
    if (!env.OBCF_KV) return;
    // Write a deny-list tombstone (honored even within the registry grace window) and
    // drop the allow-list snapshot. The tombstone TTL covers the max session lifetime.
    try {
        await env.OBCF_KV.put(revokedJtiKey(userId, jti), '1', { expirationTtl: maxAgeSeconds });
    } finally {
        await env.OBCF_KV.delete(sessionRegistryKey(userId, jti)).catch((error) => {
            console.warn(
                JSON.stringify({ event: 'auth_session_registry_delete_failed', error: redactErrorForLog(error) }),
            );
        });
    }
}

/**
 * Whether something created at `createdMs` is older than the user's last revoke-all, so a pending
 * sign-in can be held to the same marker as a session. A tie is not older, as for sessions. Without
 * a creation time, without KV, or when the marker cannot be read, the answer is yes: a sign-in that
 * cannot be checked is refused, which is what a session gets.
 */
export async function createdBeforeRevocation(userId: string, createdMs: number, env: AuthEnv): Promise<boolean> {
    if (!Number.isFinite(createdMs) || createdMs <= 0 || !env.OBCF_KV) return true;
    try {
        // "All but one session" ends a sign-in that is under way as well: it is nobody's session yet
        const revokedSince = parseRevokedSince(await env.OBCF_KV.get(revokedSinceKey(userId)));
        if (!revokedSince) return false;
        return !Number.isFinite(revokedSince.at) || createdMs < revokedSince.at;
    } catch {
        return true;
    }
}

/**
 * Revoke every session for a user (used by password change/reset). Fails loudly. The mark in D1 comes first
 * (`markAccessEnded`): from then on no session from before changes anything, at any location.
 */
export async function revokeAllUserSessions(
    userId: string,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<void> {
    const maxAgeSeconds = resolveSessionMaxAge(env, options);
    await allOrFirstError([
        async () => env.OBCF_D1 && markAccessEnded(userId, env),
        // Millisecond granularity so a session reissued in the same second as the revoke
        // (e.g. change-password-then-stay-signed-in) is not wrongly invalidated.
        async () => env.OBCF_KV?.put(revokedSinceKey(userId), String(Date.now()), { expirationTtl: maxAgeSeconds }),
    ]);
}

// ============================================================
// Listing and managing a user's own sessions (the sessions page)
// ============================================================

/** One of a user's sessions, as the sessions page sees it. Never carries the raw `jti`. */
export interface SessionSummary {
    /** Opaque id: an HMAC of the jti under AUTH_SECRET. Only the owner's listing can map it back. */
    id: string;
    name: string | null;
    createdAt: number;
    expiresAt: number;
    device: string | null;
    ip: string | null;
    geo: string | null;
    current: boolean;
}

/** The maximum sessions a listing walks; KV `list` pages are 1000 keys, so one page is plenty. */
const SESSION_LIST_LIMIT = 200;
const SESSION_NAME_MAX = 40;

/** Opaque, stable public id for a session: HMAC-SHA256 of the jti, truncated. */
export async function sessionPublicId(jti: string, env: AuthEnv): Promise<string> {
    return (await hmacSign(`sess:${jti}`, resolveAuthSecret(env))).slice(0, 22);
}

/** What a session cookie says about itself, read without KV (see `readSessionIdentity`). */
export interface SessionIdentity {
    userId: string;
    jti: string;
    /** When the session was issued, epoch ms. */
    createdMs: number;
    /** When the person last proved who they are (a real sign-in), epoch ms; null when never. */
    authAt: number | null;
    /** How the session signed in; null for a session minted without one. */
    signInMethod: string | null;
}

/**
 * The caller's cookie after signature + expiry checks, or null. No KV read, so it says nothing
 * about revocation: pair it with `getSession`.
 */
export async function readSessionIdentity(request: Request, env: AuthEnv): Promise<SessionIdentity | null> {
    const token = parseCookies(request.headers.get('Cookie'))[resolveSessionCookieName(env)];
    if (!token) return null;
    try {
        const payload = await verifyJwt<SessionTokenPayload>(token, resolveAuthSecret(env));
        if (!payload?.sub || !payload.jti) return null;
        const authAt = Number(payload.authAt);
        return {
            userId: payload.sub,
            jti: payload.jti,
            createdMs: Number(payload.cms) || (Number(payload.iat) || 0) * 1000,
            authAt: Number.isFinite(authAt) && authAt > 0 ? authAt : null,
            signInMethod: typeof payload.signInMethod === 'string' ? payload.signInMethod : null,
        };
    } catch {
        return null;
    }
}

interface ListedSession {
    key: string;
    jti: string;
    metadata: SessionMetadata | null;
    expiration?: number;
}

/**
 * The user's live registry records. Records created before a bulk "revoked since" marker
 * (password change or reset) are already dead for getSession but stay in KV until their TTL,
 * so they are left out here too.
 */
async function listRegistryKeys(userId: string, env: AuthEnv): Promise<ListedSession[]> {
    if (!env.OBCF_KV) return [];
    const prefix = `${userKey('auth', userId, 'sess')}:`;
    const [result, revokedSinceRaw] = await Promise.all([
        env.OBCF_KV.list<SessionMetadata>({ prefix, limit: SESSION_LIST_LIMIT }),
        env.OBCF_KV.get(revokedSinceKey(userId)),
    ]);
    const revokedSince = parseRevokedSince(revokedSinceRaw);
    const revokedAt = revokedSince?.at || 0;
    return result.keys
        .map((key) => ({
            key: key.name,
            jti: key.name.slice(prefix.length),
            metadata: (key.metadata as SessionMetadata | undefined) ?? null,
            expiration: key.expiration,
        }))
        .filter((entry) => !revokedAt || entry.jti === revokedSince?.keep || (entry.metadata?.c ?? 0) >= revokedAt);
}

/**
 * Every live session of `userId`, newest first. `currentJti` marks the caller's own session.
 * KV `list` is eventually consistent (up to about a minute), so a session opened seconds ago may
 * be missing briefly. Expired records vanish through their TTL, so there is no "expired" state.
 */
export async function listUserSessions(
    userId: string,
    env: AuthEnv,
    currentJti?: string | null,
): Promise<SessionSummary[]> {
    const keys = await listRegistryKeys(userId, env);
    const summaries = await Promise.all(
        keys.map(async (entry): Promise<SessionSummary> => {
            const meta = entry.metadata;
            return {
                id: await sessionPublicId(entry.jti, env),
                name: meta?.n ?? null,
                createdAt: meta?.c ?? 0,
                expiresAt: meta?.e ?? (entry.expiration ? entry.expiration * 1000 : 0),
                device: meta?.ua ?? null,
                ip: meta?.ip ?? null,
                geo: meta?.geo ?? null,
                current: Boolean(currentJti) && entry.jti === currentJti,
            };
        }),
    );
    return summaries.sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Map a public id back to the owner's jti. Only `userId`'s own keys are searched, so a caller
 * can never address another user's session, whatever id they send.
 */
export async function findUserSessionJti(
    userId: string,
    publicId: string,
    env: AuthEnv,
): Promise<ListedSession | null> {
    for (const entry of await listRegistryKeys(userId, env)) {
        if ((await sessionPublicId(entry.jti, env)) === publicId) return entry;
    }
    return null;
}

/** Rename one of the user's sessions (1 to 40 characters). Re-puts the record with new metadata, same TTL. */
export async function renameUserSession(
    userId: string,
    publicId: string,
    name: string,
    env: AuthEnv,
): Promise<SessionSummary | null> {
    if (!env.OBCF_KV) return null;
    const trimmed = name.trim().slice(0, SESSION_NAME_MAX);
    if (!trimmed) throw new RangeError('Session name is required');
    const entry = await findUserSessionJti(userId, publicId, env);
    if (!entry) return null;
    const value = await env.OBCF_KV.get(entry.key);
    if (value === null) return null;
    const ttl = entry.expiration ? Math.max(60, entry.expiration - Math.floor(Date.now() / 1000)) : undefined;
    const metadata: SessionMetadata = { ...(entry.metadata ?? { c: 0, e: 0 }), n: trimmed };
    await env.OBCF_KV.put(entry.key, value, { ...(ttl ? { expirationTtl: ttl } : {}), metadata });
    return {
        id: publicId,
        name: trimmed,
        createdAt: metadata.c,
        expiresAt: metadata.e,
        device: metadata.ua ?? null,
        ip: metadata.ip ?? null,
        geo: metadata.geo ?? null,
        current: false,
    };
}

/** Revoke one of the user's sessions by public id. False when no such session is theirs. */
export async function revokeUserSessionById(
    userId: string,
    publicId: string,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<boolean> {
    const entry = await findUserSessionJti(userId, publicId, env);
    if (!entry) return false;
    await revokeSession(userId, entry.jti, env, options);
    return true;
}

/**
 * Sign out every session except `currentJti`. The "revoked since" marker is written with the session it
 * spares, so it also ends one the listing has not heard of yet (KV lists up to a minute late); the listed
 * ones get their tombstone too, which is what the answer counts. One mark in D1 says the same at every
 * location at once: from then on only `currentJti`, and sessions opened later, change anything.
 */
export async function revokeOtherUserSessions(
    userId: string,
    currentJti: string,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<number> {
    const maxAgeSeconds = resolveSessionMaxAge(env, options);
    let ended = 0;
    await allOrFirstError([
        async () => env.OBCF_D1 && markOtherSessionsEnded(userId, currentJti, env, maxAgeSeconds * 1000),
        async () => {
            const others = (await listRegistryKeys(userId, env)).filter((entry) => entry.jti !== currentJti);
            ended = others.length;
            await Promise.all(others.map((entry) => tombstoneSession(userId, entry.jti, env, maxAgeSeconds)));
        },
        async () =>
            env.OBCF_KV?.put(revokedSinceKey(userId), `${Date.now()}:${currentJti}`, {
                expirationTtl: maxAgeSeconds,
            }),
    ]);
    return ended;
}

/**
 * Was the caller's session ended on purpose (revoked from another device, or by a password
 * change) rather than simply missing or expired? Lets a 401 tell the person what happened.
 * Two KV reads; call it only on a request that already failed authentication.
 */
export async function wasSessionRevoked(request: Request, env: AuthEnv): Promise<boolean> {
    if (!env.OBCF_KV) return false;
    const token = parseCookies(request.headers.get('Cookie'))[resolveSessionCookieName(env)];
    if (!token) return false;
    let payload: SessionTokenPayload | null;
    try {
        payload = await verifyJwt<SessionTokenPayload>(token, resolveAuthSecret(env));
    } catch {
        return false;
    }
    if (!payload?.sub || !payload.jti) return false;
    try {
        const [tombstone, revokedSince] = await Promise.all([
            env.OBCF_KV.get(revokedJtiKey(payload.sub, payload.jti)),
            env.OBCF_KV.get(revokedSinceKey(payload.sub)),
        ]);
        if (tombstone) return true;
        const since = parseRevokedSince(revokedSince);
        const revokedAt = since?.at || 0;
        const createdMs = Number(payload.cms) || 0;
        return revokedAt > 0 && since?.keep !== payload.jti && createdMs > 0 && createdMs < revokedAt;
    } catch {
        return false;
    }
}

/**
 * Sign the user out everywhere AND delete every session record, with its device, masked IP and
 * location. For an erasure: a "revoked since" marker alone would leave those records in KV until
 * their TTL. Returns how many records were deleted.
 */
export async function purgeUserSessions(
    userId: string,
    env: AuthEnv,
    options?: CreateAuthConfigOptions,
): Promise<number> {
    if (!env.OBCF_KV) return 0;
    await revokeAllUserSessions(userId, env, options);
    const prefix = `${userKey('auth', userId, 'sess')}:`;
    let deleted = 0;
    let cursor: string | undefined;
    do {
        const page = await env.OBCF_KV.list({ prefix, cursor, limit: 1000 });
        await Promise.all(page.keys.map((key) => env.OBCF_KV!.delete(key.name)));
        deleted += page.keys.length;
        cursor = page.list_complete ? undefined : (page as { cursor?: string }).cursor;
    } while (cursor);
    return deleted;
}
