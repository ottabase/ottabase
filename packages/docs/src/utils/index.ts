import { headingId, parseMarkdown, plainText } from '../markdown';
import type { DocGroup, DocPage, DocsSearch, DocsSearchHit, DocsSource, TocItem } from '../types';

export { headingId };

/** Extract a title from markdown content (first # heading) */
export function extractTitle(content: string): string {
    // Strip BOM and zero-width chars that may appear at file start
    const clean = content.replace(/^\uFEFF/, '');
    const match = clean.match(/^#\s+(.+)$/m);
    return match ? plainText(match[1]!) : 'Untitled';
}

/** Convert a filename to a URL-friendly slug */
export function fileNameToSlug(fileName: string): string {
    return fileName
        .replace(/\.(md|mdx)$/i, '')
        .replace(/README/i, 'index')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

/** Common acronyms that should stay fully uppercase in derived titles (slugs are lowercase). */
const TITLE_ACRONYMS = new Set([
    'api',
    'url',
    'id',
    'ui',
    'ux',
    'sdk',
    'cli',
    'http',
    'https',
    'json',
    'html',
    'css',
    'jwt',
    'kv',
    'r2',
    'd1',
    'db',
    'sql',
    'rls',
    'orm',
    'rbac',
    'crud',
    'ssr',
    'spa',
    'seo',
    'cdn',
    'dns',
    'ai',
    'os',
    'pdf',
    'svg',
    'ci',
    'cd',
]);

/** A file's name as a title in sentence case, acronyms kept: "api-pagination" → "API pagination". */
export function slugToTitle(slug: string): string {
    return slug
        .replace(/-/g, ' ')
        .split(' ')
        .map((word, index) =>
            TITLE_ACRONYMS.has(word.toLowerCase())
                ? word.toUpperCase()
                : index === 0
                  ? word.charAt(0).toUpperCase() + word.slice(1)
                  : word,
        )
        .join(' ')
        .replace(/^Index$/, 'Overview');
}

/** The headings a table of contents lists (h2 to h4), with the ids the renderer gives them. */
export function extractToc(content: string): TocItem[] {
    return parseMarkdown(content).flatMap((block) =>
        block.type === 'heading' && block.level > 1 && block.level < 5
            ? [{ id: block.id, text: plainText(block.text), level: block.level }]
            : [],
    );
}

/**
 * Organize pages into the groups a rail shows: a page's own `group` when it has one, its source's label otherwise.
 * Sources keep their order, and groups inside a source appear in the order its pages name them.
 */
export function organizePages(sources: DocsSource[]): DocGroup[] {
    const groups = new Map<string, DocGroup>();
    for (const source of sources) {
        for (const page of source.pages) {
            const label = page.group ?? source.label;
            const group = groups.get(label) ?? { label, order: source.order ?? 0, pages: [] };
            groups.set(label, group);
            group.pages.push(page);
        }
    }

    const isIndex = (page: DocPage) => page.slug === 'index' || page.slug.endsWith('/index');
    for (const group of groups.values()) {
        // index pages first
        group.pages.sort((a, b) => Number(isIndex(b)) - Number(isIndex(a)) || (a.order ?? 50) - (b.order ?? 50));
    }
    return Array.from(groups.values()).sort((a, b) => a.order - b.order);
}

/** Every page with its full slug, in the order the rail lists them: what "previous" and "next" mean. */
export function listPages(sources: DocsSource[]): { slug: string; page: DocPage; group: string }[] {
    const slugs = new Map(
        sources.flatMap((source) => source.pages.map((page) => [page, buildPageSlug(source, page)] as const)),
    );
    return organizePages(sources).flatMap((group) =>
        group.pages.map((page) => ({ slug: slugs.get(page)!, page, group: group.label })),
    );
}

/**
 * An address as this viewer writes it. People paste what they see in the repository, so `guides/DESIGN_SYSTEM.md` and
 * `packages/ui/README` mean the pages `guides/design-system` and `packages/ui`.
 */
export function normalizeDocSlug(slug: string): string {
    return slug
        .split('/')
        .filter(Boolean)
        .map((part) => part.replace(/\.mdx?$/i, ''))
        .filter((part, index, parts) => !(index > 0 && index === parts.length - 1 && /^readme$/i.test(part)))
        .map((part) =>
            part
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, ''),
        )
        .join('/');
}

/** Find a page by its slug across all sources: the full slug first, then the page's own, then a pasted file name. */
export function findPageBySlug(sources: DocsSource[], slug: string): DocPage | undefined {
    const find = (matches: (source: DocsSource, page: DocPage) => boolean) => {
        for (const source of sources) {
            const page = source.pages.find((candidate) => matches(source, candidate));
            if (page) return page;
        }
        return undefined;
    };
    const tidy = normalizeDocSlug(slug);
    return (
        find((source, page) => buildPageSlug(source, page) === slug) ??
        find((_, page) => page.slug === slug) ??
        find((source, page) => buildPageSlug(source, page) === tidy)
    );
}

/** The pages whose names come closest to an address that leads nowhere, best first. */
export function similarPages(sources: DocsSource[], slug: string, limit = 4): { slug: string; page: DocPage }[] {
    const words = (text: string) =>
        normalizeDocSlug(text)
            .split(/[/-]/)
            .filter((word) => word.length > 1);
    const wanted = words(slug.split('/').pop() ?? '');
    return listPages(sources)
        .map((entry) => {
            const own = words(`${entry.page.slug} ${entry.page.title}`);
            const score = wanted.reduce((sum, word) => {
                if (own.includes(word)) return sum + 2;
                return (
                    sum +
                    (own.some(
                        (other) =>
                            Math.min(word.length, other.length) > 3 &&
                            (other.startsWith(word) || word.startsWith(other)),
                    )
                        ? 1
                        : 0)
                );
            }, 0);
            return { ...entry, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ slug: found, page }) => ({ slug: found, page }));
}

/** A page's `sourcePath` as a path in the repository, whatever a bundler put in front of it. */
export const toRepoPath = (sourcePath: string) => sourcePath.replace(/^\/+/, '').replace(/^(?:\.\.\/)+/, '');

/**
 * Where a relative address written in `page` leads: a page of this viewer, or the path of a file it does not have.
 * `undefined` for an address that is not relative (`https:`, `mailto:`, `#section`).
 */
export function resolveDocPath(
    sources: DocsSource[],
    page: DocPage,
    href: string,
): { slug?: string; path: string; hash: string } | undefined {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return undefined;
    const [address = '', anchor] = href.split('#');
    const steps = address.startsWith('/')
        ? []
        : toRepoPath(page.sourcePath ?? '')
              .split('/')
              .slice(0, -1);
    for (const step of address.split('?')[0]!.split('/')) {
        if (step === '..') steps.pop();
        else if (step && step !== '.') steps.push(step);
    }
    const path = steps.join('/');
    const hash = anchor ? `#${anchor}` : '';
    for (const source of sources) {
        for (const candidate of source.pages) {
            const own = candidate.sourcePath && toRepoPath(candidate.sourcePath);
            // A link to a folder means the README in it
            if (own && (own === path || own === `${path}/README.md`)) {
                return { slug: buildPageSlug(source, candidate), path, hash };
            }
        }
    }
    return { path, hash };
}

/** Build a full slug for a page within a source */
export function buildPageSlug(source: DocsSource, page: DocPage): string {
    if (source.basePath) {
        return `${source.basePath}/${page.slug}`;
    }
    return page.slug;
}

/** One hit as a docs search endpoint returns it (`GET <endpoint>?q=…&limit=…` → `{ hits: [...] }`). */
export interface RemoteDocsSearchHit {
    /** Repo path of the page, e.g. `packages/queue/README.md` or `docs/API_PAGINATION.md` */
    id: string;
    title: string;
    heading?: string;
    excerpt?: string;
    /** Where the page can be read outside this viewer */
    url?: string;
}

export interface RemoteDocsSearchOptions {
    /** Hits per query (default 8) */
    limit?: number;
    /** Map a hit's repo path to a page slug in this viewer; `undefined` links the hit to its `url` instead. */
    resolveSlug?: (id: string) => string | undefined;
}

const str = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

/**
 * A `DocsConfig.search` backed by a docs search endpoint, such as the one `apps/otta-docs-mcp` serves at
 * `/api/search`. The response is untrusted: hits without a string `id` and `title` are dropped, and the UI
 * renders the text as text and sanitises the link. A failed request throws, which the sidebar shows quietly.
 */
export function createRemoteDocsSearch(endpoint: string, options: RemoteDocsSearchOptions = {}): DocsSearch {
    const { limit = 8, resolveSlug } = options;
    return async (query, signal) => {
        const params = new URLSearchParams({ q: query, limit: String(limit) });
        const response = await fetch(`${endpoint}${endpoint.includes('?') ? '&' : '?'}${params}`, { signal });
        if (!response.ok) throw new Error(`Docs search failed (${response.status})`);
        const body = (await response.json()) as { hits?: unknown };
        const hits = Array.isArray(body?.hits)
            ? (body.hits as Partial<Record<keyof RemoteDocsSearchHit, unknown>>[])
            : [];
        return hits.flatMap((hit): DocsSearchHit[] => {
            const id = str(hit?.id);
            const title = str(hit?.title);
            if (!id || !title) return [];
            const slug = resolveSlug?.(id);
            return [
                {
                    title,
                    heading: str(hit.heading),
                    excerpt: str(hit.excerpt),
                    ...(slug ? { slug } : { href: str(hit.url) }),
                },
            ];
        });
    };
}
