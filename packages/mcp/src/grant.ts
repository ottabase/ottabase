// ============================================================
// What a token may touch: the app's list, narrowed by the token's scopes
// ============================================================

/** What the app lets agents do with one model. Listing a model makes it readable. */
export interface ModelAccess {
    /** Default true. */
    read?: boolean;
    /** Create and update. Default false. */
    write?: boolean;
    /** Default false. */
    delete?: boolean;
    /** Row action keys (`static adminActions`) agents may run. Default none. */
    actions?: string[];
    /**
     * Declares that this model's rows belong to the person, not the organization: its row
     * security filters on the user, so the person's rows follow them across every organization
     * they belong to, and a token issued in one organization reads what they made in another.
     * List a model this way only when that is intended. The app's wiring test refuses a
     * user-scoped model without this declaration, so the wider reach is always a decision.
     */
    personal?: boolean;
}

/** The app's list of exposed models, keyed by entity (`posts`, `todos`). A deployment decision. */
export type AgentModels = Record<string, ModelAccess>;

/** One model's operations a token may use, after its scopes. */
export interface ModelGrant {
    read: boolean;
    write: boolean;
    delete: boolean;
    actions: string[];
}

/** What a token may touch. The app's policy path refuses anything outside it. */
export interface AgentGrant {
    models: Record<string, ModelGrant>;
}

/** The scope every agent token needs. */
export const READ_SCOPE = 'read';
/** The scope writes, deletes and row actions need, on top of the model allowing them. */
export const WRITE_SCOPE = 'write';

/**
 * The API KEY scopes for agent access, namespaced on purpose: an app's key scopes are free-form
 * and app-wide, so the bare words `read` and `write` on a key minted for some other integration
 * must not silently make it an agent key. OAuth tokens exist only for agent access and keep the
 * bare names.
 */
export const AGENT_KEY_READ_SCOPE = 'agent:read';
export const AGENT_KEY_WRITE_SCOPE = 'agent:write';

/**
 * An API key's scopes in the grant vocabulary. Only the two agent scopes count: a `*` key, or
 * one holding other scopes, maps to nothing and fails closed (refuse it with a hint to mint a
 * key carrying `agent:read`, rather than authenticating it into an empty grant).
 */
export function agentScopesOfKey(scopes: readonly string[]): string[] {
    const mapped: string[] = [];
    if (scopes.includes(AGENT_KEY_READ_SCOPE)) mapped.push(READ_SCOPE);
    if (scopes.includes(AGENT_KEY_WRITE_SCOPE)) mapped.push(WRITE_SCOPE);
    return mapped;
}

/**
 * The grant of a token holding `scopes`: each listed model, its write, delete and actions kept
 * only when the token has `write`. A token without `read` gets nothing.
 */
export function grantFor(models: AgentModels, scopes: readonly string[]): AgentGrant {
    const grant: AgentGrant = { models: {} };
    if (!scopes.includes(READ_SCOPE)) return grant;
    const canWrite = scopes.includes(WRITE_SCOPE);
    for (const [model, access] of Object.entries(models)) {
        grant.models[model] = {
            read: access.read !== false,
            write: canWrite && access.write === true,
            delete: canWrite && access.delete === true,
            actions: canWrite ? [...(access.actions ?? [])] : [],
        };
    }
    return grant;
}
