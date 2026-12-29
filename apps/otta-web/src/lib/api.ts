/**
 * Configured API client for the Vite app.
 * - Request-only transport (presentation happens at the Query boundary)
 * - Type-safe error handling
 * - x-app-id and x-org-id headers from global state
 */

import { appIdAtom, globalStore, isAuthenticatedAtom, organizationIdAtom, userAtom } from '@/ottabase/state/appState';
import { ApiError, createApiClient, type ApiFunction, type ApiRequestOptions, type HttpMethod } from '@ottabase/api';
import type { OttaQueryErrorContext } from '@ottabase/ottaorm/client';
import { AUTH_STORAGE_KEY, invalidateAuthSession } from '@ottabase/auth/react';
import { requestSessionRefresh } from './auth';
import { withNotice } from '@ottabase/utils/url';
import { toast } from 'sonner';
import { isReportable, reportProblem } from './report-problem';

const CURRENT_ORG_KEY = 'ottabase.current-org-id';
let authInvalidationStarted = false;

/**
 * Get auth token from storage/context.
 */
function getAuthToken(): string | null {
    // Cookie-based sessions do not require a bearer token by default.
    return null;
}

/**
 * Get current app ID from global state.
 * Falls back to reading from atom if available.
 */
function getAppId(): string | null {
    try {
        return globalStore.get(appIdAtom) ?? null;
    } catch {
        return null;
    }
}

/**
 * Get current organization ID from global state.
 * Falls back to localStorage if state not yet initialized: the remembered choice first (the org
 * switcher's value, the Platform scope included), then the cached session's organization. Until
 * the first session read settles the active-org atom is empty (see useAppSessionState), and the
 * cached session would name the person's workspace instead of what they chose. The server still
 * checks whatever is named.
 */
function getOrganizationId(): string | null {
    // Never send org context when not authenticated.
    try {
        const isAuthenticated = globalStore.get(isAuthenticatedAtom);
        if (!isAuthenticated) {
            return null;
        }
    } catch {
        // ignore atom read issues and continue to storage fallback
    }

    try {
        const orgId = globalStore.get(organizationIdAtom);
        if (orgId) return orgId;
    } catch {
        // State not yet initialized, try localStorage fallback
    }

    try {
        // Stored as JSON by the shared storage helpers (see getStoredOrganizationId in ./auth).
        const remembered = JSON.parse(localStorage.getItem(CURRENT_ORG_KEY) ?? 'null') as unknown;
        if (typeof remembered === 'string' && remembered) return remembered;
    } catch {
        // A malformed value: fall through to the cached session
    }

    try {
        const sessionRaw = localStorage.getItem(AUTH_STORAGE_KEY);
        if (!sessionRaw) return null;
        const session = JSON.parse(sessionRaw) as { user?: { organizationId?: string | null } };
        return session.user?.organizationId ?? null;
    } catch {
        return null;
    }
}

/**
 * Report one terminal framework request failure.
 *
 * OttaQueryProvider invokes this after its retry budget is exhausted. Keeping
 * presentation here, rather than inside the transport, prevents intermediate
 * attempts and deduped observers from producing duplicate toasts.
 */
export function reportApiError(error: unknown, context?: Pick<OttaQueryErrorContext, 'meta'>): void {
    if (error instanceof DOMException && error.name === 'AbortError') {
        return;
    }
    // `inline`: the page already says it, where it happened. What the app does about it still runs (the setup wizard, a
    // session that ended); a second notice in the corner does not.
    const shown = context?.meta?.errorPresentation === 'inline';

    if (!(error instanceof ApiError)) {
        console.error('Unexpected query error:', error);
        if (shown) return;
        toast.error('Something went wrong', reportAction(error));
        return;
    }

    // Skip toast for certain error types that are handled locally
    if (error.code === 'HANDLED' || error.status === 422) {
        return;
    }

    // A refusal the page that asked answers itself, where it happened (`meta: { handledCodes: ['POST_LOCKED'] }`)
    const handled = context?.meta?.handledCodes;
    if (Array.isArray(handled) && error.code && handled.includes(error.code)) {
        return;
    }

    // 501 NOT_CONFIGURED = a feature left dormant on this deployment (no secret configured).
    // The copy is for the OPERATOR, and the surface that asked already hides itself, so a
    // toast only tells an end user about a feature they cannot see or act on.
    if (error.status === 501 && (error.code || '').toUpperCase() === 'NOT_CONFIGURED') {
        return;
    }

    if (error.status === 503) {
        const code = (error.code || '').toUpperCase();

        // Platform not initialized → redirect to bootstrap wizard
        if (code === 'PLATFORM_NOT_READY') {
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/__bootstrap__')) {
                window.location.href = '/__bootstrap__';
            }
            return;
        }

        if (shown) return;
        const message =
            code === 'READONLY_MODE'
                ? 'The platform is in read-only mode'
                : error.message?.toLowerCase().includes('lockdown')
                  ? 'Lockdown enforced'
                  : 'Service temporarily unavailable';
        toast.error(message, {
            description: error.hint || 'Please try again shortly.',
        });
        return;
    }

    // Show different toast styles based on error type
    if (error.isUnauthorized()) {
        const ended = error.response?.headers.get('X-Session-Ended');
        // Signed in, but a two-factor policy confines the session until it is on: not a sign-out.
        // The client below already asked for a fresh session; with `twoFactorSetupRequired` on
        // it, ProtectedRoute sends the person to /security.
        if (ended === 'two-factor-setup') return;
        handleUnauthorized(ended === 'revoked');
        return;
    }
    if (shown) return;

    if (error.isForbidden()) {
        toast.error('Access denied', {
            description: error.hint || 'Your account does not have permission to perform this action.',
        });
        return;
    }

    if (error.isRateLimited()) {
        toast.error('Too many requests', {
            description: error.hint || 'Please wait a moment and try again',
        });
        return;
    }

    if (error.isServerError()) {
        toast.error(error.message, {
            description:
                error.messages.length > 1
                    ? error.messages.join(' ')
                    : (typeof error.details === 'string' ? error.details : undefined) ||
                      error.hint ||
                      'Something went wrong',
            ...reportAction(error),
        });
        return;
    }

    // Default error toast
    toast.error(error.message, {
        description:
            error.messages.length > 1
                ? error.messages.join(' ')
                : (typeof error.details === 'string' ? error.details : undefined) || error.hint,
    });
}

/** A "Report" button on the toast of a failure that is ours to hear about, when the app has somewhere to report to. */
function reportAction(error: unknown) {
    return isReportable(error)
        ? { action: { label: 'Report', onClick: () => reportProblem(error, { newTab: true }) } }
        : {};
}

/**
 * The session is gone: clear client auth state and land on /login with a notice saying why.
 * `revoked` comes from the worker (`X-Session-Ended: revoked` on the 401) when the session was
 * signed out from another device or by a password change; otherwise it simply expired.
 */
function handleUnauthorized(revoked = false): void {
    // A successful sign-in can occur without reloading the module (for example
    // while already on /login). Re-arm the guard for that new session.
    if (authInvalidationStarted) {
        try {
            if (globalStore.get(isAuthenticatedAtom)) {
                authInvalidationStarted = false;
            }
        } catch {
            // Keep the existing guard when auth state cannot be read.
        }
    }

    if (authInvalidationStarted) return;
    authInvalidationStarted = true;

    const code = revoked ? 'session-revoked' : 'session-expired';
    invalidateAuthSession();
    try {
        globalStore.set(organizationIdAtom, null);
        globalStore.set(isAuthenticatedAtom, false);
        globalStore.set(userAtom, null);
    } catch {
        // ignore store update failures
    }
    try {
        localStorage.removeItem(CURRENT_ORG_KEY);
    } catch {
        // ignore storage failures
    }
    // A full load on purpose (even from /login): it drops every in-memory trace of the old
    // session, and the root notice handler shows the code on arrival.
    if (typeof window !== 'undefined') window.location.href = withNotice('/login', code);
}

/**
 * Configured API client for the app.
 *
 * @example
 * ```typescript
 * import { api } from "@/lib/api";
 *
 * // Simple GET
 * const data = await api<User>("/api/users/me");
 *
 * // GET with params
 * const posts = await api<Post[]>("/api/posts", {
 *   params: { limit: 10, page: 1 }
 * });
 *
 * // POST with body
 * const newPost = await api<Post>("/api/posts", {
 *   method: "POST",
 *   body: { title: "Hello", content: "World" }
 * });
 *
 * // Shorthand syntax for simple method calls
 * await api("/api/posts/1", "DELETE");
 * await api("/api/posts/1", "GET");
 *
 * // Transport errors are always thrown; interaction/query boundaries present them.
 * try {
 *   await api("/api/sensitive", { skipAuth: true });
 * } catch (error) {
 *   // Handle locally
 * }
 * ```
 */
const transport = createApiClient({
    baseUrl: '',
    getAuthToken,
    defaultHeaders: () => {
        const headers: Record<string, string> = {
            Accept: 'application/json',
        };

        // Read appId from global state
        const appId = getAppId();
        if (appId) {
            headers['X-App-Id'] = appId;
        }

        // Read organizationId from global state
        const organizationId = getOrganizationId();
        if (organizationId) {
            headers['X-Org-Id'] = organizationId;
        }

        return headers;
    },
    timeout: 30000,
});

/** Last time a confined 401 asked for a session read; a burst of failing requests asks once. */
let confinedRefreshAt = 0;

/**
 * A 401 marked `X-Session-Ended: two-factor-setup` means the session is fine but a two-factor
 * policy (for the active organization) now confines it. Re-read the session so its
 * `twoFactorSetupRequired` flag routes the person to /security. Never a sign-out. Done here,
 * not in `reportApiError`, so queries that present their own errors are covered too.
 */
function noticeConfinedSession(error: unknown): void {
    if (!(error instanceof ApiError) || !error.isUnauthorized()) return;
    if (error.response?.headers.get('X-Session-Ended') !== 'two-factor-setup') return;
    if (Date.now() - confinedRefreshAt < 10_000) return;
    confinedRefreshAt = Date.now();
    requestSessionRefresh();
}

export const api = (async (endpoint: string, optionsOrMethod?: ApiRequestOptions | HttpMethod) => {
    try {
        return await transport(endpoint, optionsOrMethod as ApiRequestOptions);
    } catch (error) {
        noticeConfinedSession(error);
        throw error;
    }
}) as ApiFunction;

// Re-export types for convenience
export { ApiError, getErrorMessage, getErrorMessages, isApiError } from '@ottabase/api';
export type {
    ApiClientConfig,
    ApiErrorResponse,
    ApiFunction,
    ApiRequestOptions,
    ApiResponseType,
    HttpMethod,
} from '@ottabase/api';
