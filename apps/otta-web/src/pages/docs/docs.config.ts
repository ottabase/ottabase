import type { DocPage, DocsConfig, DocsSource } from '@ottabase/docs';
import { createRemoteDocsSearch, extractTitle, fileNameToSlug, slugToTitle } from '@ottabase/docs';
import { GUIDES, PACKAGES, type Outline } from './docs-outline';
import { createDocsSlugResolver } from './docs-search';

type Modules = Record<string, string | (() => Promise<string>)>;

/** Names, groups and orders pages the way the outline does. A page it leaves out goes last, under the source's label. */
function arrange(pages: DocPage[], outline: Outline): DocPage[] {
    const entries = outline.flatMap(({ group, pages: listed }) => listed.map((entry) => ({ group, ...entry })));
    const places = new Map(entries.map((entry, order) => [entry.slug, { ...entry, order }]));
    return pages
        .map((page) => {
            const place = places.get(page.slug);
            if (!place) return { ...page, order: entries.length };
            const { group, title, description, order } = place;
            return { ...page, group, order, title: title ?? page.title, description: description ?? page.description };
        })
        .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

/**
 * Load markdown files from Vite's import.meta.glob result into a DocsSource.
 * Usage: createDocsSource('Guides', import.meta.glob('/docs/*.md', { eager: true, query: '?raw', import: 'default' }))
 */
export function createDocsSource(
    label: string,
    modules: Modules,
    options?: { basePath?: string; order?: number; outline?: Outline },
): DocsSource {
    const pages = Object.entries(modules).map(([filePath, content]): DocPage => {
        const slug = fileNameToSlug(filePath.split('/').pop() || '');
        const own = typeof content === 'string' ? extractTitle(content) : 'Untitled';
        return { slug, title: own === 'Untitled' ? slugToTitle(slug) : own, content, sourcePath: filePath };
    });
    return {
        label,
        basePath: options?.basePath,
        order: options?.order ?? 0,
        pages: arrange(pages, options?.outline ?? []),
    };
}

/**
 * Create a DocsSource from package README files. A package is called by its folder's name: every one of them is
 * `@ottabase/…`, so the scope would only push the names out of the rail.
 * @param modules - Vite glob result for package READMEs
 * @param options.descriptions - Vite glob result for `description` in each package.json
 */
export function createPackageSource(
    modules: Modules,
    options?: { order?: number; outline?: Outline; descriptions?: Record<string, string | undefined> },
): DocsSource {
    const folder = (filePath: string) => /packages\/([^/]+)\//.exec(filePath)?.[1] ?? 'unknown';
    const descriptions = new Map(
        Object.entries(options?.descriptions ?? {}).map(([filePath, text]) => [folder(filePath), text]),
    );
    const pages = Object.entries(modules).map(([filePath, content]): DocPage => {
        const name = folder(filePath);
        return { slug: name, title: name, description: descriptions.get(name), content, sourcePath: filePath };
    });
    return {
        label: 'More packages',
        basePath: 'packages',
        order: options?.order ?? 10,
        pages: arrange(pages, options?.outline ?? []),
    };
}

// --- Load documentation sources ---

// 1. The repository's own README and quickstart, and its docs directory. Not a study of something that is not built: a
// reader would take it for a guide.
const guidesModules = import.meta.glob(
    ['/../../README.md', '/../../QUICKSTART.md', '/../../docs/*.md', '!/../../docs/BLOG_PUBLIC_SURFACE.md'],
    { query: '?raw', import: 'default' },
) as Record<string, () => Promise<string>>;

// 2. Package READMEs (toggle on/off by commenting this line)
const packageModules = import.meta.glob('/../../packages/*/README.md', {
    query: '?raw',
    import: 'default',
}) as Record<string, () => Promise<string>>;

// Only this one field of each file ends up in the bundle
const packageDescriptions = import.meta.glob('/../../packages/*/package.json', {
    import: 'description',
    eager: true,
}) as Record<string, string | undefined>;

const sources: DocsSource[] = [
    createDocsSource('More guides', guidesModules, { basePath: 'guides', order: 0, outline: GUIDES }),
    // Set to empty {} to disable package READMEs
    createPackageSource(packageModules, { order: 10, outline: PACKAGES, descriptions: packageDescriptions }),
];

// 3. Full-text search, set at build time (e.g. https://mcp.ottabase.com/api/search). Unset: the sidebar keeps its
// title filter only and no request leaves the app.
const searchUrl = import.meta.env.VITE_DOCS_SEARCH_URL;

/** What this app serves itself out of the repository: its own public folder. */
const PUBLIC_FOLDER = 'apps/otta-web/public/';

export const docsConfig: DocsConfig = {
    theme: 'standard',
    codeRenderMode: 'ui-code-highlight',
    sources,
    sourceUrl: 'https://github.com/ottabase/ottabase/blob/main',
    resolveImage: (path) => (path.startsWith(PUBLIC_FOLDER) ? `/${path.slice(PUBLIC_FOLDER.length)}` : undefined),
    search: searchUrl
        ? createRemoteDocsSearch(searchUrl, { limit: 8, resolveSlug: createDocsSlugResolver(sources) })
        : undefined,
};
