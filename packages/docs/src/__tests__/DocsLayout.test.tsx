import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DocsLayout } from '../components/DocsLayout';

const mockConfig = {
    theme: 'standard' as const,
    sources: [
        {
            label: 'Guides',
            basePath: 'guides',
            pages: [{ slug: 'intro', title: 'Intro', content: '# Intro\nHello world.' }],
        },
    ],
};

describe('DocsLayout', () => {
    it('renders sidebar with theme switcher', () => {
        render(<DocsLayout config={mockConfig} activeSlug="guides/intro" />);

        const switcher = screen.getByRole('group', { name: /layout density/i });
        expect(switcher).toBeInTheDocument();

        const buttons = switcher.querySelectorAll('button');
        expect(buttons).toHaveLength(3);
        expect(buttons[0]).toHaveAttribute('title', 'Compact');
        expect(buttons[1]).toHaveAttribute('title', 'Standard');
        expect(buttons[2]).toHaveAttribute('title', 'Spacious');
    });

    it('calls onNavigate when clicking nav link', () => {
        const onNavigate = vi.fn();
        render(<DocsLayout config={mockConfig} activeSlug="guides/intro" onNavigate={onNavigate} />);

        fireEvent.click(screen.getByRole('button', { name: 'Intro' }));
        expect(onNavigate).toHaveBeenCalledWith('guides/intro');
    });

    it('empties the filter on the first Escape on a phone, and closes the menu on the second', () => {
        render(<DocsLayout config={mockConfig} activeSlug="guides/intro" />);
        fireEvent.click(screen.getByRole('button', { name: /^docs\s*intro$/i }));
        const drawer = screen.getByRole('dialog', { name: 'Docs' });
        const filter = within(drawer).getByRole('textbox', { name: /search documentation/i });
        filter.focus();
        fireEvent.change(filter, { target: { value: 'nothing like it' } });
        expect(within(drawer).queryByRole('button', { name: 'Intro' })).toBeNull();

        fireEvent.keyDown(filter, { key: 'Escape' });
        expect(filter).toHaveValue('');
        expect(within(drawer).getByRole('button', { name: 'Intro' })).toBeInTheDocument();
        fireEvent.keyDown(filter, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('lets the app say what stands at an address without a page, with the pages that are close', () => {
        const notFound = vi.fn(({ slug, suggestions }: { slug: string; suggestions: React.ReactNode }) => (
            <div>
                <h1>Nothing at {slug}</h1>
                {suggestions}
            </div>
        ));
        const { rerender } = render(<DocsLayout config={mockConfig} activeSlug="guides/intr" notFound={notFound} />);
        expect(screen.getByRole('heading', { name: 'Nothing at guides/intr' })).toBeInTheDocument();
        const sheet = document.querySelector<HTMLElement>('[data-slot="docs-sheet"]')!;
        expect(within(sheet).getByText('Intro')).toBeInTheDocument();

        rerender(<DocsLayout config={mockConfig} activeSlug="guides/xyzzy" notFound={notFound} />);
        expect(notFound).toHaveBeenLastCalledWith({ slug: 'guides/xyzzy', suggestions: null });
    });

    it('persists theme to localStorage when switching', () => {
        const setItem = vi.spyOn(Storage.prototype, 'setItem');
        render(<DocsLayout config={mockConfig} activeSlug="guides/intro" />);

        const switcher = screen.getByRole('group', { name: /layout density/i });
        const compactBtn = switcher.querySelectorAll('button')[0];

        fireEvent.click(compactBtn!);
        expect(setItem).toHaveBeenCalledWith('ottabase.docs.theme', 'compact');

        setItem.mockRestore();
    });

    it('opens the same rail as a menu on a phone, and closes it on Escape or once a page is chosen', () => {
        const onNavigate = vi.fn();
        render(<DocsLayout config={mockConfig} activeSlug="guides/intro" onNavigate={onNavigate} />);
        // The bar says where you are
        const menu = screen.getByRole('button', { name: /^docs\s*intro$/i });

        fireEvent.click(menu);
        const drawer = screen.getByRole('dialog', { name: 'Docs' });
        expect(within(drawer).getByRole('textbox', { name: /search documentation/i })).toBeInTheDocument();
        fireEvent.keyDown(drawer, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.click(menu);
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Intro' }));
        expect(onNavigate).toHaveBeenCalledWith('guides/intro');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('DocsLayout with addresses', () => {
    const page = (slug: string, content: string, sourcePath: string) => ({ slug, title: slug, content, sourcePath });
    const config = {
        sourceUrl: 'https://example.com/repo/blob/main',
        resolveImage: (path: string) => (path.startsWith('public/') ? path.replace('public', '') : undefined),
        sources: [
            {
                label: 'Guides',
                basePath: 'guides',
                pages: [
                    page(
                        'design-system',
                        '# Design\n\n## Tokens\n\n[Auth](../packages/auth/README.md#setup) [Code](../src/a.ts) ' +
                            '![Shot](../public/shot.png) ![Gone](../other/gone.png)\n\n## Colour\n\nText.',
                        '../../docs/DESIGN_SYSTEM.md',
                    ),
                ],
            },
            {
                label: 'Packages',
                basePath: 'packages',
                pages: [page('auth', '# Auth\n\n## Setup\n\nText.', '../../packages/auth/README.md')],
            },
        ],
    };
    const hrefFor = (slug: string) => `/docs/${slug}`;

    it('marks the current page, links to the others, and offers the next one', () => {
        const onNavigate = vi.fn();
        render(
            <DocsLayout config={config} activeSlug="guides/DESIGN_SYSTEM" hrefFor={hrefFor} onNavigate={onNavigate} />,
        );
        const rail = screen.getByRole('navigation', { name: 'Docs' });
        expect(within(rail).getByRole('link', { name: 'design-system' })).toHaveAttribute('aria-current', 'page');
        expect(within(rail).getByRole('link', { name: 'auth' })).toHaveAttribute('href', '/docs/packages/auth');

        const next = within(screen.getByRole('navigation', { name: 'More pages' })).getByRole('link', { name: /auth/ });
        fireEvent.click(next, { ctrlKey: true });
        expect(onNavigate).not.toHaveBeenCalled();
        fireEvent.click(next);
        expect(onNavigate).toHaveBeenCalledWith('packages/auth');
    });

    it('follows a relative link inside the viewer, to its heading, and sends other files to the source', () => {
        const onNavigate = vi.fn();
        const { rerender } = render(
            <DocsLayout config={config} activeSlug="guides/design-system" hrefFor={hrefFor} onNavigate={onNavigate} />,
        );
        expect(screen.getByRole('link', { name: 'Code' })).toHaveAttribute(
            'href',
            'https://example.com/repo/blob/main/src/a.ts',
        );
        expect(screen.getByRole('img', { name: 'Shot' })).toHaveAttribute('src', '/shot.png');
        expect(screen.queryByRole('img', { name: 'Gone' })).not.toBeInTheDocument();

        const link = screen.getByRole('link', { name: 'Auth' });
        expect(link).toHaveAttribute('href', '/docs/packages/auth#setup');
        fireEvent.click(link);
        expect(onNavigate).toHaveBeenCalledWith('packages/auth');
        rerender(<DocsLayout config={config} activeSlug="packages/auth" hrefFor={hrefFor} onNavigate={onNavigate} />);
        expect(window.location.hash).toBe('#setup');
        window.history.replaceState(null, '', '/');
    });

    it('starts a page at its top, and goes back to where the reader was', () => {
        const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        const at = (slug: string) => <DocsLayout config={config} activeSlug={slug} hrefFor={hrefFor} />;
        window.history.replaceState({ key: 'a' }, '', '/');
        const { rerender } = render(at('guides/design-system'));
        vi.stubGlobal('scrollY', 640);
        fireEvent.click(screen.getByRole('link', { name: 'Auth' }));
        window.history.replaceState({ key: 'b' }, '', '/');
        rerender(at('packages/auth'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });

        window.history.replaceState({ key: 'a' }, '', '/');
        rerender(at('guides/design-system'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 640, behavior: 'instant' });

        // The same page by a new link is a new visit
        rerender(at('packages/auth'));
        window.history.replaceState({ key: 'c' }, '', '/');
        rerender(at('guides/design-system'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
        window.history.replaceState(null, '', '/');
        vi.unstubAllGlobals();
        scrollTo.mockRestore();
    });

    it('says so when an address leads nowhere, and offers what is close', () => {
        const onNavigate = vi.fn();
        render(<DocsLayout config={config} activeSlug="guides/design" hrefFor={hrefFor} onNavigate={onNavigate} />);
        const main = document.querySelector<HTMLElement>('[data-slot="docs-sheet"]')!;
        expect(within(main).getByRole('heading', { name: 'There is no page at this address' })).toBeInTheDocument();
        fireEvent.click(within(main).getByRole('link', { name: 'design-system' }));
        expect(onNavigate).toHaveBeenCalledWith('guides/design-system');
    });

    it('shows the host’s own landing page, and the first page where there is none', () => {
        const { rerender } = render(<DocsLayout config={config} hrefFor={hrefFor} home={<h1>Everything</h1>} />);
        expect(screen.getByRole('heading', { name: 'Everything' })).toBeInTheDocument();
        rerender(<DocsLayout config={config} hrefFor={hrefFor} />);
        expect(screen.getByRole('heading', { name: 'Design' })).toBeInTheDocument();
    });

    it('says when a page did not load, loads it on a second try, and drops an answer that comes too late', async () => {
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
        const content = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('# Back again');
        let answer = (_: string) => {};
        const slow = () => new Promise<string>((resolve) => (answer = resolve));
        const sources = [
            {
                label: 'Guides',
                pages: [
                    { slug: 'slow', title: 'Slow', content: slow },
                    { slug: 'flaky', title: 'Flaky', content },
                ],
            },
        ];
        const { rerender } = render(<DocsLayout config={{ sources }} activeSlug="slow" />);
        rerender(<DocsLayout config={{ sources }} activeSlug="flaky" />);
        fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
        expect(await screen.findByRole('heading', { name: 'Back again' })).toBeInTheDocument();
        answer('# Too late');
        await Promise.resolve();
        expect(screen.queryByRole('heading', { name: 'Too late' })).not.toBeInTheDocument();
        quiet.mockRestore();
    });
});
