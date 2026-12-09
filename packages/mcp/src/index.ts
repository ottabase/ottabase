// ============================================================
// @ottabase/mcp: agent access, headless
// ============================================================
// The tools and the grant, without the MCP SDK: an app's own assistant uses these with
// `@ottabase/ottaai`. The `/api/mcp` route and the package manifest are `@ottabase/mcp/server`.
// ============================================================

export {
    AGENT_KEY_READ_SCOPE,
    AGENT_KEY_WRITE_SCOPE,
    agentScopesOfKey,
    grantFor,
    READ_SCOPE,
    WRITE_SCOPE,
} from './grant';
export type { AgentGrant, AgentModels, ModelAccess, ModelGrant } from './grant';
export { buildOpenApiDocument } from './openapi';
export type { OpenApiOptions } from './openapi';
export { createAgentTools, MAX_QUERY_LIMIT } from './tools';
export type {
    AgentActionInput,
    AgentCaller,
    AgentCallRecord,
    AgentToolAnnotations,
    AgentToolDefinition,
    AgentToolResult,
    AgentTools,
    AgentToolsOptions,
} from './tools';
