/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** Docs full-text search endpoint (`GET ?q=&limit=`), e.g. https://mcp.ottabase.com/api/search. Unset: off. */
    readonly VITE_DOCS_SEARCH_URL?: string;
    /** `1` shows the TanStack Query devtools button in development. */
    readonly VITE_QUERY_DEVTOOLS?: string;
}

// otta:begin demo
/** The repo's packages, read at build time (vite.package-index.ts). */
declare module 'virtual:package-index' {
    const index: { name: string; what: string; uses: string[] }[];
    export default index;
}
// otta:end demo
