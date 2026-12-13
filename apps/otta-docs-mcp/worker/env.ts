// ============================================================
// The Worker's bindings, as wrangler.jsonc declares them (keep the two in step)
// ============================================================
// All optional: `wrangler dev` and the tests run with none of them, and every caller falls
// back (keyword search, no answers, no sync; without its allowance `/mcp` never reaches AI Search).
// Only the production env binds them.
// ============================================================

import type { AiSearchNamespace, RateLimit } from '@cloudflare/workers-types';

export interface DocsEnv {
    /** AI Search namespace `ottabase-docs`; the corpus lives in its `docs` instance. */
    DOCS_SEARCH?: AiSearchNamespace;
    /** Per-address limit on `/api/search`. */
    SEARCH_LIMIT?: RateLimit;
    /** Per-address limit on `/api/ask`, which runs a model. */
    ASK_LIMIT?: RateLimit;
    /** One shared allowance (per Cloudflare location) on the AI Search queries `search_docs` runs over `/mcp`. */
    MCP_SEARCH_LIMIT?: RateLimit;
}
