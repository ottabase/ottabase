import { describe, expect, it } from 'vitest';
import {
    extractTitle,
    extractToc,
    fileNameToSlug,
    slugToTitle,
    organizePages,
    findPageBySlug,
    buildPageSlug,
    listPages,
    normalizeDocSlug,
    resolveDocPath,
    similarPages,
} from '../utils';
import type { DocsSource } from '../types';

describe('extractTitle', () => {
    it('extracts h1 from markdown', () => {
        expect(extractTitle('# Hello World\nSome content')).toBe('Hello World');
    });

    it('returns Untitled for content without h1', () => {
        expect(extractTitle('Some content without heading')).toBe('Untitled');
    });

    it('handles BOM at start of file', () => {
        expect(extractTitle('\uFEFF# My Title\nContent')).toBe('My Title');
    });

    it('extracts first h1 only', () => {
        expect(extractTitle('# First\n## Second\n# Third')).toBe('First');
    });
});

describe('fileNameToSlug', () => {
    it('converts filename to slug', () => {
        expect(fileNameToSlug('API_PAGINATION.md')).toBe('api-pagination');
    });

    it('converts README to index', () => {
        expect(fileNameToSlug('README.md')).toBe('index');
    });

    it('handles mdx extension', () => {
        expect(fileNameToSlug('getting-started.mdx')).toBe('getting-started');
    });
});

describe('slugToTitle', () => {
    it('converts slug to a sentence-case title, preserving acronyms', () => {
        expect(slugToTitle('api-pagination')).toBe('API pagination');
        expect(slugToTitle('getting-started')).toBe('Getting started');
    });

    it('converts index to Overview', () => {
        expect(slugToTitle('index')).toBe('Overview');
    });
});

describe('extractToc', () => {
    it('extracts h2-h4 headings', () => {
        const content = '# Title\n## Section 1\n### Sub 1\n## Section 2';
        const toc = extractToc(content);
        expect(toc).toHaveLength(3);
        expect(toc[0]).toEqual({ id: 'section-1', text: 'Section 1', level: 2 });
        expect(toc[1]).toEqual({ id: 'sub-1', text: 'Sub 1', level: 3 });
        expect(toc[2]).toEqual({ id: 'section-2', text: 'Section 2', level: 2 });
    });

    it('skips headings inside code blocks', () => {
        const content = '## Real Heading\n```\n## Code Heading\n```\n## Another Real';
        const toc = extractToc(content);
        expect(toc).toHaveLength(2);
    });

    it('deduplicates heading IDs', () => {
        const content = '## Setup\n## Usage\n## Setup';
        const toc = extractToc(content);
        expect(toc[0].id).toBe('setup');
        expect(toc[2].id).toBe('setup-1');
    });
});

describe('organizePages', () => {
    it('groups and sorts pages', () => {
        const sources: DocsSource[] = [
            { label: 'Guides', order: 0, pages: [{ slug: 'intro', title: 'Intro', content: '' }] },
            { label: 'API', order: 1, pages: [{ slug: 'endpoints', title: 'Endpoints', content: '' }] },
        ];
        const groups = organizePages(sources);
        expect(groups).toHaveLength(2);
        expect(groups[0].label).toBe('Guides');
        expect(groups[1].label).toBe('API');
    });

    it('puts a page under its own group, in the order the pages name them', () => {
        const page = (slug: string, group?: string) => ({ slug, title: slug, content: '', group });
        const sources: DocsSource[] = [
            {
                label: 'Packages',
                basePath: 'packages',
                order: 1,
                pages: [page('a', 'Data'), page('b'), page('c', 'Data')],
            },
            { label: 'Guides', basePath: 'guides', order: 0, pages: [page('z', 'Start'), page('a', 'Deploy')] },
        ];
        expect(organizePages(sources).map((group) => [group.label, group.pages.map((p) => p.slug)])).toEqual([
            ['Start', ['z']],
            ['Deploy', ['a']],
            ['Data', ['a', 'c']],
            ['Packages', ['b']],
        ]);
        // Two sources may use the same slug: each keeps its own address, and "next" follows the rail
        expect(listPages(sources).map((entry) => entry.slug)).toEqual([
            'guides/z',
            'guides/a',
            'packages/a',
            'packages/c',
            'packages/b',
        ]);
    });
});

describe('findPageBySlug', () => {
    const sources: DocsSource[] = [
        { label: 'Guides', basePath: 'guides', pages: [{ slug: 'intro', title: 'Intro', content: 'test' }] },
        { label: 'Packages', basePath: 'packages', pages: [{ slug: 'utils', title: 'Utils', content: 'test' }] },
    ];

    it('finds page with basePath', () => {
        const page = findPageBySlug(sources, 'guides/intro');
        expect(page?.title).toBe('Intro');
    });

    it('finds page by slug only', () => {
        const page = findPageBySlug(sources, 'utils');
        expect(page?.title).toBe('Utils');
    });

    it('finds a page by the file name people paste', () => {
        const design: DocsSource[] = [
            {
                label: 'Guides',
                basePath: 'guides',
                pages: [{ slug: 'design-system', title: 'Design system', content: '' }],
            },
        ];
        expect(findPageBySlug(design, 'guides/DESIGN_SYSTEM.md')?.title).toBe('Design system');
        expect(normalizeDocSlug('packages/ui/README.md')).toBe('packages/ui');
        expect(similarPages(design, 'guides/design-tokens').map((entry) => entry.slug)).toEqual([
            'guides/design-system',
        ]);
        expect(similarPages(design, 'guides/zebra')).toEqual([]);
    });

    it('returns undefined for unknown slug', () => {
        expect(findPageBySlug(sources, 'nonexistent')).toBeUndefined();
    });
});

describe('buildPageSlug', () => {
    it('prepends basePath', () => {
        const source: DocsSource = { label: 'Guides', basePath: 'guides', pages: [] };
        expect(buildPageSlug(source, { slug: 'intro', title: 'Intro', content: '' })).toBe('guides/intro');
    });

    it('returns slug without basePath', () => {
        const source: DocsSource = { label: 'Guides', pages: [] };
        expect(buildPageSlug(source, { slug: 'intro', title: 'Intro', content: '' })).toBe('intro');
    });
});

describe('resolveDocPath', () => {
    const page = (slug: string, sourcePath: string) => ({ slug, title: slug, content: '', sourcePath });
    const auth = page('auth', '../../packages/auth/README.md');
    const design = page('design-system', '../../docs/DESIGN_SYSTEM.md');
    const sources: DocsSource[] = [
        { label: 'Guides', basePath: 'guides', pages: [design] },
        { label: 'Packages', basePath: 'packages', pages: [auth] },
    ];

    it('follows a relative link to the page that has it', () => {
        expect(resolveDocPath(sources, auth, '../../docs/DESIGN_SYSTEM.md#tokens')).toEqual({
            slug: 'guides/design-system',
            path: 'docs/DESIGN_SYSTEM.md',
            hash: '#tokens',
        });
        expect(resolveDocPath(sources, design, '../packages/auth')?.slug).toBe('packages/auth');
        expect(resolveDocPath(sources, design, '../packages/auth/')?.slug).toBe('packages/auth');
        expect(resolveDocPath(sources, design, '/packages/auth/README.md')?.slug).toBe('packages/auth');
    });

    it('gives the path of a file it does not have, and leaves other addresses alone', () => {
        expect(resolveDocPath(sources, auth, './src/index.ts')).toEqual({
            path: 'packages/auth/src/index.ts',
            hash: '',
        });
        for (const href of ['https://example.com', 'mailto:a@b.co', '#setup', '//cdn.example.com']) {
            expect(resolveDocPath(sources, auth, href)).toBeUndefined();
        }
    });
});
