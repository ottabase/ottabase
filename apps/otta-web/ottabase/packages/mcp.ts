// ============================================================
// Agent access (@ottabase/mcp): the app's records as tools for AI agents
// ============================================================
// `/api/mcp` is a remote MCP server. An agent (Claude Code, Cursor, a script) calls it with a
// personal API key, or an OAuth access token from "Connect" (ottabase/packages/oauth-server.ts),
// and acts as that person inside one organization (the key's, or the one picked on the consent
// page): their permissions there, RLS, the CRUD route's own rules, audit. The same tools
// back the in-app assistant (`agentTools`), and a key may call `/api/ottaorm/*` directly for the
// models listed below (the OpenAPI document at `/api/openapi.json` describes them).
//
// `agentModels` is the deployment decision: what reaches someone else's AI. Listing a model
// makes it readable; writes, deletes and row actions are opt-in per model, and a key without
// the `write` scope gets none of them. Every listed model must be in `GENERIC_CRUD_ALLOWLIST`.
// ============================================================

import {
    AGENT_KEY_READ_SCOPE,
    agentScopesOfKey,
    createAgentTools,
    grantFor,
    READ_SCOPE,
    type AgentCallRecord,
    type AgentGrant,
    type AgentModels,
} from '@ottabase/mcp';
import { createMcpPackage } from '@ottabase/mcp/server';
import type { SecurityContext } from '@ottabase/ottaorm';
import { AuditLog } from '@ottabase/ottaorm/models';
import { errorResponse, redactErrorForLog } from '@ottabase/utils/http-errors';
import { getOttabaseConfig } from '../config.loader';
import { API_KEY_PREFIX, apiKeys } from './apikeys';
import { oauthServer } from './oauth-server'; // otta:only oauth-server
import { sha256Hex } from '@ottabase/oauth-server'; // otta:only oauth-server

// Worker modules are imported on first use, as caller.ts does: they import the package list back.

export const agentModels: AgentModels = {
    posts: { read: true, actions: ['feature', 'unfeature'] }, // otta:only ottablog
    // Todos are the person's own (user-scoped rows): they follow the person across organizations.
    todos: { read: true, write: true, delete: true, personal: true }, // otta:only demo
};

/** How the caller arrived: the MCP endpoint, a key on the REST route, or the in-app assistant. */
export type AgentVia = 'mcp' | 'rest' | 'assistant';

/** A token holder: one user in one organization, with the grant the token allows. */
export interface AgentPrincipal {
    userId: string;
    securityContext: SecurityContext;
    grant: AgentGrant;
    via: AgentVia;
    keyId?: string;
    /** The OAuth client, for a token from "Connect". */
    clientId?: string;
}

const unauthorized = (message: string) => errorResponse(message, 401, { code: 'UNAUTHORIZED' });

/** Whether a request carries one of this app's agent tokens, so a route reads it instead of the session. */
export function carriesAgentToken(request: Request): boolean {
    const token = apiKeys.readToken(request);
    if (token?.startsWith(API_KEY_PREFIX)) return true;
    if (oauthServer.isToken(token)) return true; // otta:only oauth-server
    return false;
}

/** The person in the organization, or null when they are no longer an active member there. */
async function principalFor(
    env: CloudflareEnv,
    who: { userId: string; organizationId: string; scopes: string[] },
    via: Exclude<AgentVia, 'assistant'>,
    origin: { keyId?: string; clientId?: string },
): Promise<AgentPrincipal | null> {
    // Throws SecurityContextUnavailableError (503) when membership cannot be resolved.
    const { securityContextFor } = await import('../../worker/lib/auth-utils');
    const securityContext = await securityContextFor({ userId: who.userId, organizationId: who.organizationId }, env);
    if (!securityContext) return null;
    return { userId: who.userId, securityContext, grant: grantFor(agentModels, who.scopes), via, ...origin };
}

/**
 * The refusal for a token that IS valid but whose owner may not act: removed from the
 * organization, or held by its two-factor rule. A 403, not a 401: MCP clients answer a 401
 * `invalid_token` by refreshing or reconnecting, a loop that cannot help here.
 */
const ownerCannotAct = (what: string) =>
    errorResponse(
        `The ${what}'s owner can no longer act in its organization: removed from it, or held by its two-factor rule`,
        403,
        {
            code: 'FORBIDDEN',
        },
    );

// otta:begin oauth-server
/** An OAuth access token to a principal: the same checks as a key, and the same limiter. */
async function authenticateOAuth(
    token: string,
    request: Request,
    env: CloudflareEnv,
    via: Exclude<AgentVia, 'assistant'>,
): Promise<AgentPrincipal | Response> {
    const origin = new URL(request.url).origin;
    const refuse = (message: string) => {
        const response = unauthorized(message);
        response.headers.set('WWW-Authenticate', oauthServer.challenge(origin, 'invalid_token'));
        return response;
    };
    const verified = await oauthServer.verify(env, token, origin);
    if (!verified || !verified.scopes.includes(READ_SCOPE)) return refuse('The access token is not valid');
    const { enforceApiKeyRateLimit } = await import('../../worker/lib/rate-limiting');
    // Per person and client; a client id may be a long URL, so it is hashed into the key.
    const client = (await sha256Hex(verified.clientId)).slice(0, 16);
    const limited = await enforceApiKeyRateLimit(env, `oauth-${verified.userId}-${client}`);
    if (limited) return limited;
    const principal = await principalFor(env, verified, via, { clientId: verified.clientId });
    return principal ?? ownerCannotAct('token');
}
// otta:end oauth-server

/**
 * A bearer API key (or, with the OAuth server, an access token) to a principal, or the 401/403 to answer. Refuses an organization-wide key
 * (no person to act as), a key of another app sharing the database, a key with no organization,
 * and a key whose owner is no longer a member of its organization or is held by its two-factor rule. A key needs `agent:read`.
 */
export async function authenticateAgent(
    request: Request,
    env: CloudflareEnv,
    via: Exclude<AgentVia, 'assistant'>,
): Promise<AgentPrincipal | Response> {
    // otta:begin oauth-server
    const bearer = apiKeys.readToken(request);
    if (bearer && oauthServer.isToken(bearer)) return authenticateOAuth(bearer, request, env, via);
    // otta:end oauth-server
    const auth = await apiKeys.authenticate(request, env, { scopes: [AGENT_KEY_READ_SCOPE] });
    if (auth instanceof Response) return auth;
    const { key, subject } = auth;
    if (subject.appId !== getOttabaseConfig(env).appId) return unauthorized('The API key is not valid');
    if (!subject.userId) {
        return errorResponse('Organization keys cannot act for an agent. Create a personal key.', 403, {
            code: 'FORBIDDEN',
        });
    }
    if (!subject.organizationId) {
        return errorResponse('This key belongs to no organization. Create it from inside an organization.', 403, {
            code: 'FORBIDDEN',
        });
    }
    // Only the two agent key scopes count. A `*` key passed the scope gate above but maps to
    // nothing: agent access is minted deliberately, never inherited by a key made for something else.
    const scopes = agentScopesOfKey(key.scopes);
    if (!scopes.includes(READ_SCOPE)) {
        return errorResponse(
            `This key does not carry the agent scopes. Create one with '${AGENT_KEY_READ_SCOPE}'.`,
            403,
            {
                code: 'FORBIDDEN',
            },
        );
    }
    const principal = await principalFor(
        env,
        { userId: subject.userId, organizationId: subject.organizationId, scopes },
        via,
        { keyId: key.id },
    );
    return principal ?? ownerCannotAct('API key');
}

/**
 * The agent tools for one request, bound to the app's policy path: model operations run
 * `runOttaormCrud` with the principal, row actions run CrudHub's action runner, and every call
 * leaves one audit row.
 */
export function agentTools(env: CloudflareEnv, request: Request) {
    return createAgentTools<AgentPrincipal>({
        origin: new URL(request.url).origin,
        crud: async (crudRequest, caller) => {
            const { runOttaormCrud } = await import('../../worker/routes/ottaorm-crud');
            return runOttaormCrud({ request: crudRequest, env, url: new URL(crudRequest.url) }, caller);
        },
        action: async (caller, { model, id, action }) => {
            const [{ authorizeOrgHubAction, runCrudHubAction }, { makeApiRouteContext }, { getKillSwitchStatus }] =
                await Promise.all([
                    import('../../worker/routes/admin-crudhub'),
                    import('../../worker/lib/api-context'),
                    import('../../worker/lib/killswitch'),
                ]);
            // Own keys only: a model name such as 'constructor' must not find Object's members.
            const granted = Object.prototype.hasOwnProperty.call(caller.grant.models, model)
                ? caller.grant.models[model].actions
                : [];
            if (!granted.includes(action)) {
                return errorResponse(`This token cannot run '${action}' on '${model}'`, 403, { code: 'FORBIDDEN' });
            }
            if (getKillSwitchStatus(env).readonly) {
                return errorResponse('Read-only mode is enabled', 503, { code: 'READONLY_MODE' });
            }
            const permissions = caller.securityContext.permissions;
            const denied = authorizeOrgHubAction(model, permissions);
            if (denied) return denied;
            return runCrudHubAction(
                makeApiRouteContext(request, env),
                { model, id, key: action },
                {
                    user: { id: caller.userId },
                    organizationId: caller.securityContext.organizationId ?? null,
                    appId: caller.securityContext.appId ?? getOttabaseConfig(env).appId,
                    permissions,
                    securityContext: caller.securityContext,
                    source: caller.via,
                    metadata: { keyId: caller.keyId, clientId: caller.clientId },
                },
            );
        },
        onCall: (caller, record) => auditAgentCall(request, caller, record),
    });
}

/**
 * One audit row per agent call, whichever door it came through: the MCP tools and the assistant
 * write it from `onCall`, the keyed REST route from `auditAgentRest`. Never fails the call.
 */
async function auditAgentCall(request: Request, caller: AgentPrincipal, record: AgentCallRecord): Promise<void> {
    try {
        await AuditLog.log({
            userId: caller.userId,
            organizationId: caller.securityContext.organizationId ?? undefined,
            appId: caller.securityContext.appId ?? undefined,
            action: `agent:${record.tool}`,
            resourceType: record.model ?? 'agent',
            resourceId: record.recordId,
            metadata: {
                via: caller.via,
                keyId: caller.keyId,
                clientId: caller.clientId,
                tool: record.tool,
                action: record.action,
                argumentKeys: record.argumentKeys,
                rows: record.rows,
                ms: record.ms,
                httpStatus: record.status,
            },
            ipAddress: request.headers.get('cf-connecting-ip') ?? undefined,
            userAgent: request.headers.get('user-agent')?.slice(0, 200) ?? undefined,
            status: record.status < 400 ? 'success' : 'failure',
        });
    } catch (error) {
        console.error(JSON.stringify({ event: 'agent_audit_failed', error: redactErrorForLog(error) }));
    }
}

/**
 * The audit row for one keyed REST call (`/api/ottaorm/*` with a token): the same shape as a
 * tool call's, with the method as the tool. Model and id come from the path alone, so the
 * request body is never read here.
 */
export async function auditAgentRest(
    request: Request,
    caller: AgentPrincipal,
    response: Response,
    ms: number,
): Promise<void> {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    // /api/ottaorm/<model>/<id?>
    const model = segments[2];
    const recordId = segments[3];
    await auditAgentCall(request, caller, {
        tool: `rest:${request.method.toLowerCase()}`,
        model,
        recordId,
        status: response.status,
        ms,
        argumentKeys: [],
    });
}

export const mcpPackage = createMcpPackage<CloudflareEnv, AgentPrincipal>({
    authenticate: (request, env) => authenticateAgent(request, env, 'mcp'),
    // A 401 names the OAuth server (RFC 9728), so Claude and ChatGPT start "Connect" from it.
    challenge: (request) => oauthServer.challenge(new URL(request.url).origin), // otta:only oauth-server
    tools: agentTools,
    server: { name: getOttabaseConfig().appId, title: getOttabaseConfig().appName },
    openapi: { models: agentModels, title: `${getOttabaseConfig().appName} API` },
    env: {
        required: [
            {
                key: 'OBCF_RATE_LIMITER_ASSISTANT',
                kind: 'binding',
                description: 'Assistant question limit, 3 a minute per person. Required in production.',
            },
        ],
    },
});
