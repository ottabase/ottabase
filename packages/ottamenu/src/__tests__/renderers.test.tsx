// ---------------------------------------------------------------------------
// Ottamenu – Renderer component tests
// Tests rendering of all 6 menu types via MenuRenderer + individual renderers.
// ---------------------------------------------------------------------------

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MenuForRender, MenuRenderType } from '../render/types';
import type { MenuItemDto } from '../types';

// Mock @tanstack/react-router Link as a simple <a>
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children, activeOptions: _activeOptions, ...rest }: any) => (
        // jsdom cannot navigate
        <a href={to} {...rest} onClick={(event) => event.preventDefault()}>
            {children}
        </a>
    ),
}));

// Import after mocks
import { DropdownMenuRenderer } from '../render/DropdownMenuRenderer';
import { FlyoutMenuRenderer } from '../render/FlyoutMenuRenderer';
import { FooterMenuRenderer } from '../render/FooterMenuRenderer';
import { MenuRenderer } from '../render/MenuRenderer';
import { MegaMenuRenderer } from '../render/MegaMenuRenderer';
import { MenuItemLink } from '../render/MenuItemLink';
import type { ResolvedMenuSlotData } from '../render/MenuSlotRenderer';
import { MenuSlotRenderer } from '../render/MenuSlotRenderer';
import { NavbarMenuRenderer } from '../render/NavbarMenuRenderer';
import { SidebarMenuRenderer } from '../render/SidebarMenuRenderer';

// ── Test data ────────────────────────────────────────────────────────────
function makeItem(overrides: Partial<MenuItemDto> & { id: string; name: string }): MenuItemDto {
    return {
        menuId: 'menu-1',
        link: `/${overrides.name.toLowerCase().replace(/\s+/g, '-')}`,
        sortOrder: 0,
        ...overrides,
    };
}

/** Flat menu (no nesting) */
const flatItems: MenuItemDto[] = [
    makeItem({ id: '1', name: 'Home', link: '/' }),
    makeItem({ id: '2', name: 'About', link: '/about' }),
    makeItem({ id: '3', name: 'Contact', link: '/contact' }),
];

/** Nested menu: mega-menu style (3 levels) */
const megaItems: MenuItemDto[] = [
    // Top-level triggers
    makeItem({ id: 'platform', name: 'Platform', link: '#' }),
    makeItem({ id: 'pricing', name: 'Pricing', link: '/pricing' }),
    // Column headers under Platform
    makeItem({ id: 'products', name: 'Products', parentId: 'platform', link: '#' }),
    makeItem({ id: 'features', name: 'Features', parentId: 'platform', link: '#' }),
    // Items under Products
    makeItem({
        id: 'claude',
        name: 'Claude',
        parentId: 'products',
        link: '/claude',
        image: '/img/claude.png',
        description: 'AI assistant',
    }),
    makeItem({
        id: 'code',
        name: 'Claude Code',
        parentId: 'products',
        link: '/code',
    }),
    // Items under Features
    makeItem({
        id: 'chrome',
        name: 'Claude in Chrome',
        parentId: 'features',
        link: '/chrome',
        newTab: true,
    }),
];

/** Footer-style menu (2 levels) */
const footerItems: MenuItemDto[] = [
    makeItem({ id: 'company', name: 'Company', link: '#' }),
    makeItem({ id: 'about', name: 'About', parentId: 'company', link: '/about' }),
    makeItem({ id: 'careers', name: 'Careers', parentId: 'company', link: '/careers' }),
    makeItem({ id: 'product', name: 'Product', link: '#' }),
    makeItem({ id: 'docs', name: 'Docs', parentId: 'product', link: '/docs' }),
];

const flatMenu: MenuForRender = { items: flatItems };

// ── MenuRenderer dispatch ────────────────────────────────────────────────
describe('MenuRenderer', () => {
    it('returns null when menu is null', () => {
        const { container } = render(<MenuRenderer menu={null} type="sidebar" />);
        expect(container.innerHTML).toBe('');
    });

    it('returns null when items array is empty', () => {
        const { container } = render(<MenuRenderer menu={{ items: [] }} type="sidebar" />);
        expect(container.innerHTML).toBe('');
    });

    it('filters authRequired items when not authenticated', () => {
        const menu: MenuForRender = {
            items: [
                makeItem({ id: '1', name: 'Public', link: '/' }),
                makeItem({ id: '2', name: 'Private', link: '/private', authRequired: true }),
            ],
        };
        render(<MenuRenderer menu={menu} type="sidebar" options={{ isAuthenticated: false }} />);
        expect(screen.getByText('Public')).toBeTruthy();
        expect(screen.queryByText('Private')).toBeNull();
    });

    it('hides everything under a members-only item, instead of moving it to the top', () => {
        const items = [
            makeItem({ id: '1', name: 'Public', link: '/' }),
            makeItem({ id: '2', name: 'Account', link: '/account', authRequired: true }),
            makeItem({ id: '3', name: 'Invoices', link: '/account/invoices', parentId: '2' }),
            makeItem({ id: '4', name: 'March', link: '/account/invoices/march', parentId: '3' }),
        ];
        const { rerender } = render(
            <MenuRenderer menu={{ items }} type="sidebar" options={{ isAuthenticated: false }} />,
        );
        expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Public']);
        rerender(<MenuRenderer menu={{ items }} type="sidebar" options={{ isAuthenticated: true }} />);
        expect(screen.getByText('March')).toBeTruthy();
    });

    it('shows authRequired items when authenticated', () => {
        const menu: MenuForRender = {
            items: [
                makeItem({ id: '1', name: 'Public', link: '/' }),
                makeItem({ id: '2', name: 'Private', link: '/private', authRequired: true }),
            ],
        };
        render(<MenuRenderer menu={menu} type="sidebar" options={{ isAuthenticated: true }} />);
        expect(screen.getByText('Public')).toBeTruthy();
        expect(screen.getByText('Private')).toBeTruthy();
    });

    it.each(['sidebar', 'flyout', 'mega', 'navbar', 'dropdown', 'footer'] as MenuRenderType[])(
        'renders without crashing for type="%s"',
        (type) => {
            const menu = type === 'footer' ? { items: footerItems } : flatMenu;
            const { container } = render(<MenuRenderer menu={menu} type={type} options={{ pathname: '/' }} />);
            expect(container.innerHTML).not.toBe('');
        },
    );
});

// ── Individual renderer tests ────────────────────────────────────────────
describe('SidebarMenuRenderer', () => {
    it('renders all top-level items', () => {
        render(<SidebarMenuRenderer items={flatItems} pathname="/" />);
        expect(screen.getByText('Home')).toBeTruthy();
        expect(screen.getByText('About')).toBeTruthy();
        expect(screen.getByText('Contact')).toBeTruthy();
    });

    it('renders as a <nav> element', () => {
        const { container } = render(<SidebarMenuRenderer items={flatItems} pathname="/" />);
        expect(container.querySelector('nav')).toBeTruthy();
    });

    const long: MenuItemDto[] = [
        makeItem({ id: 'guides', name: 'Guides', link: '#' }),
        makeItem({ id: 'start', name: 'Start', parentId: 'guides', link: '/guides/start' }),
        makeItem({ id: 'api', name: 'API', link: '/api' }),
        ...Array.from({ length: 12 }, (_, index) =>
            makeItem({ id: `e${index}`, name: `Endpoint ${index}`, parentId: 'api', link: `/api/${index}` }),
        ),
    ];
    const folds = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-expanded');

    it('opens the branch you are in and folds the rest of a long menu', () => {
        const { rerender } = render(<SidebarMenuRenderer items={long} pathname="/guides/start" />);
        expect([folds('Guides'), folds('API')]).toEqual(['true', 'false']);
        rerender(<SidebarMenuRenderer items={long} pathname="/api/3" />);
        expect([folds('Guides'), folds('API')]).toEqual(['false', 'true']);
    });

    it('lets a folded row stand in for the page inside it, and remembers what was folded by hand', () => {
        const { rerender } = render(<SidebarMenuRenderer items={long} pathname="/api/3" />);
        const link = () => screen.getByRole('link', { name: 'API' });
        expect(link().getAttribute('aria-current')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'API' }));
        expect(link().getAttribute('aria-current')).toBe('page');
        rerender(<SidebarMenuRenderer items={long} pathname="/api/4" />);
        expect(folds('API')).toBe('false');
    });

    it('shows a short menu whole', () => {
        render(<SidebarMenuRenderer items={megaItems} pathname="/elsewhere" />);
        expect([folds('Platform'), folds('Products')]).toEqual(['true', 'true']);
    });
});

describe('FlyoutMenuRenderer', () => {
    it('renders the top level as a bar and opens deeper levels beside each other', async () => {
        render(<FlyoutMenuRenderer items={megaItems} pathname="/code" />);
        expect(screen.queryByText('Products')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Platform' }));
        // The branch with the current page is marked at every level
        const products = screen.getByRole('button', { name: 'Products' });
        expect(products.getAttribute('data-glide-active')).toBe('true');
        fireEvent.click(products);
        expect(screen.getByRole('link', { name: /Claude Code/ }).getAttribute('aria-current')).toBe('page');
        fireEvent.click(screen.getByRole('button', { name: 'Features' }));
        expect(screen.queryByRole('link', { name: /Claude Code/ })).toBeNull();
    });
});

describe('MegaMenuRenderer', () => {
    it('renders top-level triggers as a horizontal nav', () => {
        const { container } = render(<MegaMenuRenderer items={megaItems} pathname="/" />);
        const nav = container.querySelector('nav');
        expect(nav).toBeTruthy();
        // Top-level items: Platform (has children → button), Pricing (leaf → link)
        expect(screen.getByRole('button', { name: 'Platform' })).toBeTruthy();
        expect(screen.getByText('Pricing')).toBeTruthy();
    });

    it('renders leaf top-level items as direct links', () => {
        render(<MegaMenuRenderer items={megaItems} pathname="/" />);
        const pricingLink = screen.getByText('Pricing').closest('a');
        expect(pricingLink).toBeTruthy();
        expect(pricingLink?.getAttribute('href')).toBe('/pricing');
    });
});

describe('NavbarMenuRenderer', () => {
    it('renders top-level items horizontally', () => {
        const { container } = render(<NavbarMenuRenderer items={flatItems} pathname="/" />);
        const nav = container.querySelector('nav');
        expect(nav).toBeTruthy();
        expect(screen.getByText('Home')).toBeTruthy();
    });
});

// ── The bar the three horizontal types share ─────────────────────────────
describe('the bar', () => {
    /** Four levels, and a parent with a page of its own */
    const deep: MenuItemDto[] = [
        makeItem({ id: 'shop', name: 'Shop', link: '/shop' }),
        makeItem({ id: 'bread', name: 'Bread', link: '#', parentId: 'shop' }),
        makeItem({ id: 'rye', name: 'Rye', link: '/shop/rye', parentId: 'bread' }),
        makeItem({ id: 'seeded', name: 'Seeded', link: '/shop/rye/seeded', parentId: 'rye' }),
        makeItem({ id: 'gifts', name: 'Gifts', link: '/shop/gifts', parentId: 'shop' }),
        makeItem({ id: 'help', name: 'Help', link: '/help', sortOrder: 1 }),
    ];
    const trigger = () => screen.getByRole('button', { name: 'Shop' });

    it.each([
        ['navbar', NavbarMenuRenderer],
        ['mega', MegaMenuRenderer],
    ])('%s: every level is in the panel, and so is the parent’s own page', (_name, Renderer) => {
        render(<Renderer items={deep} pathname="/" />);
        fireEvent.click(trigger());
        expect(trigger().getAttribute('aria-expanded')).toBe('true');
        for (const name of ['Shop', 'Rye', 'Seeded', 'Gifts']) {
            expect(screen.getByRole('link', { name }), name).toBeTruthy();
        }
    });

    it('marks only the closest item to the page, and the parent it is under', () => {
        render(<NavbarMenuRenderer items={deep} pathname="/shop/rye/dark" />);
        expect(trigger().getAttribute('data-glide-active')).toBe('true');
        fireEvent.click(trigger());
        const marked = screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page');
        expect(marked.map((link) => link.textContent)).toEqual(['Rye']);
    });

    it('closes on Escape and gives the focus back, on a press outside, and when a link is taken', () => {
        render(
            <>
                <NavbarMenuRenderer items={deep} pathname="/" />
                <p>Outside</p>
            </>,
        );
        const isOpen = () => trigger().getAttribute('aria-expanded') === 'true';
        fireEvent.click(trigger());
        const link = screen.getByRole('link', { name: 'Gifts' });
        link.focus();
        fireEvent.keyDown(link, { key: 'Escape' });
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(trigger());

        fireEvent.click(trigger());
        fireEvent.pointerDown(screen.getByText('Outside'));
        expect(isOpen()).toBe(false);

        fireEvent.click(trigger());
        fireEvent.click(screen.getByRole('link', { name: 'Gifts' }));
        expect(isOpen()).toBe(false);
    });

    it('goes into the panel with Down, through it, and on to the next item with Tab', async () => {
        render(<NavbarMenuRenderer items={deep} pathname="/" />);
        trigger().focus();
        fireEvent.keyDown(trigger(), { key: 'ArrowDown' });
        // The parent's own page is first
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Shop' })));
        fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
        expect(document.activeElement?.textContent).toBe('Rye');
        const last = screen.getByRole('link', { name: 'Gifts' });
        last.focus();
        fireEvent.keyDown(last, { key: 'Tab' });
        expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Help' }));
        expect(trigger().getAttribute('aria-expanded')).toBe('false');
    });

    it('opens under a resting mouse, not under a finger, and a press then keeps it', async () => {
        render(<NavbarMenuRenderer items={deep} pathname="/" />);
        const expanded = () => trigger().getAttribute('aria-expanded');
        fireEvent.pointerEnter(trigger(), { pointerType: 'touch' });
        await new Promise((done) => setTimeout(done, 150));
        expect(expanded()).toBe('false');
        // A tap opens it, and it stays open
        fireEvent.click(trigger());
        expect(expanded()).toBe('true');
        fireEvent.click(trigger());
        expect(expanded()).toBe('false');

        fireEvent.pointerEnter(trigger(), { pointerType: 'mouse' });
        await waitFor(() => expect(expanded()).toBe('true'));
        // Pressing what hovering already opened must not close it
        fireEvent.click(trigger());
        expect(expanded()).toBe('true');
    });

    it('folds what does not fit into one item, marked when the page is in there', async () => {
        const items = ['One', 'Two', 'Three', 'Four'].map((name, sortOrder) => makeItem({ id: name, name, sortOrder }));
        const width = vi
            .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
            .mockImplementation(() => ({ width: 100, height: 30, left: 0, right: 100, top: 0, bottom: 30 }) as DOMRect);
        const observers: Array<() => void> = [];
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(callback: (entries: unknown[]) => void) {
                    observers.push(() => callback([{ contentRect: { width: 320, height: 30 } }]));
                }
                observe() {}
                unobserve() {}
                disconnect() {}
            },
        );
        try {
            const { container } = render(<NavbarMenuRenderer items={items} pathname="/four" moreLabel="Mehr" />);
            await waitFor(() => {
                observers.forEach((notify) => notify());
                const more = [...container.querySelectorAll('button')].find((node) => !node.closest('[inert]'));
                expect(more?.textContent).toBe('Mehr');
                expect(more?.getAttribute('data-glide-active')).toBe('true');
            });
            fireEvent.click([...container.querySelectorAll('button')].find((node) => !node.closest('[inert]'))!);
            const panel = container.querySelector<HTMLElement>('[data-slot="menu-panel"]')!;
            expect(within(panel).getByRole('link', { name: 'Four' }).getAttribute('aria-current')).toBe('page');
        } finally {
            width.mockRestore();
            vi.unstubAllGlobals();
        }
    });
});

describe('DropdownMenuRenderer', () => {
    it('renders all items with popover styling', () => {
        const { container } = render(<DropdownMenuRenderer items={flatItems} pathname="/" />);
        expect(container.querySelector('.rounded-lg')).toBeTruthy();
        expect(screen.getByText('Home')).toBeTruthy();
        expect(screen.getByText('About')).toBeTruthy();
    });

    it('renders item with image', () => {
        const items = [makeItem({ id: '1', name: 'Product', link: '/p', image: '/img.png' })];
        const { container } = render(<DropdownMenuRenderer items={items} pathname="/" />);
        const img = container.querySelector('img');
        expect(img).toBeTruthy();
        expect(img?.getAttribute('src')).toBe('/img.png');
    });

    it('shows a stored image as its thumb rendition, and drops an unsafe address', () => {
        const key = 'app/media/0123456789abcdef0123456789abcdef.png';
        const items = [
            makeItem({ id: '1', name: 'Stored', link: '/s', image: { key, width: 800, variants: ['thumb'] } }),
            makeItem({ id: '2', name: 'Unsafe', link: '/u', image: 'javascript:alert(1)' }),
        ];
        const { container } = render(<DropdownMenuRenderer items={items} pathname="/" />);
        const images = container.querySelectorAll('img');
        expect(images).toHaveLength(1);
        expect(images[0].getAttribute('src')).toBe(
            '/api/files/public/app/media/0123456789abcdef0123456789abcdef/thumb.webp',
        );
    });

    it('renders item description', () => {
        const items = [makeItem({ id: '1', name: 'Product', link: '/p', description: 'A great product' })];
        render(<DropdownMenuRenderer items={items} pathname="/" />);
        expect(screen.getByText('A great product')).toBeTruthy();
    });
});

describe('FooterMenuRenderer', () => {
    it('renders top-level items only (no children)', () => {
        render(<FooterMenuRenderer items={footerItems} pathname="/" />);
        // Top-level items should render
        expect(screen.getByText('Company')).toBeTruthy();
        expect(screen.getByText('Product')).toBeTruthy();
        // Children should NOT render (footer is flat, single-level)
        expect(screen.queryByText('About')).toBeNull();
        expect(screen.queryByText('Careers')).toBeNull();
        expect(screen.queryByText('Docs')).toBeNull();
    });

    it('marks the top-level item when the page is one it does not show', () => {
        const items = [
            makeItem({ id: 'docs', name: 'Docs', link: '/docs' }),
            makeItem({ id: 'api', name: 'API', link: '/docs/api', parentId: 'docs' }),
        ];
        render(<FooterMenuRenderer items={items} pathname="/docs/api" />);
        expect(screen.getByRole('link', { name: 'Docs' }).getAttribute('aria-current')).toBe('page');
    });

    it('renders as a <nav> element', () => {
        const { container } = render(<FooterMenuRenderer items={footerItems} pathname="/" />);
        expect(container.querySelector('nav')).toBeTruthy();
    });
});

// ── MenuItemLink tests ───────────────────────────────────────────────────
describe('MenuItemLink', () => {
    it('does not apply active class to hash-only links (renders as span)', () => {
        const item = makeItem({ id: '1', name: 'Placeholder', link: '#' });
        const { container } = render(<MenuItemLink item={item} pathname="#" />);
        // Placeholder links render as span to avoid Link to="#" errors
        const el = container.querySelector('span');
        expect(el).toBeTruthy();
        expect(el?.className).toContain('text-muted-foreground');
        expect(el?.className).not.toContain('font-medium');
    });

    it('does not apply active class to empty links (renders as span)', () => {
        const item = makeItem({ id: '1', name: 'Empty', link: '' });
        const { container } = render(<MenuItemLink item={item} pathname="" />);
        const el = container.querySelector('span');
        expect(el).toBeTruthy();
        expect(el?.className).toContain('text-muted-foreground');
        expect(el?.className).not.toContain('font-medium');
    });

    it('applies active class on exact pathname match', () => {
        const item = makeItem({ id: '1', name: 'Blog', link: '/blog' });
        const { container } = render(<MenuItemLink item={item} pathname="/blog" />);
        const link = container.querySelector('a');
        expect(link?.className).toContain('bg-accent');
    });

    it('renders renderChildren instead of item.name when provided', () => {
        const item = makeItem({ id: '1', name: 'Hidden', link: '/test' });
        render(
            <MenuItemLink item={item} pathname="/" renderChildren={<span data-testid="custom">Custom Content</span>} />,
        );
        expect(screen.getByTestId('custom')).toBeTruthy();
        expect(screen.queryByText('Hidden')).toBeNull();
    });

    it('renders external links with target=_blank when newTab is true', () => {
        const item = makeItem({ id: '1', name: 'External', link: 'https://example.com', newTab: true });
        const { container } = render(<MenuItemLink item={item} pathname="/" />);
        const link = container.querySelector('a');
        expect(link?.getAttribute('target')).toBe('_blank');
        expect(link?.getAttribute('rel')).toContain('noopener');
    });
});

// ── MenuSlotRenderer tests ───────────────────────────────────────────────

/** Helper: build resolved menu slot data for tests */
function makeSlotData(
    overrides: Partial<ResolvedMenuSlotData> & { slotName: string; menuId: string },
): ResolvedMenuSlotData {
    return {
        renderType: 'sidebar',
        sortOrder: 0,
        menu: {
            id: overrides.menuId,
            name: 'Test Menu',
            slug: 'test-menu',
            type: 'sidebar',
            items: flatItems,
        },
        ...overrides,
    };
}

describe('MenuSlotRenderer', () => {
    it('returns null when no menuSlots data provided', () => {
        const { container } = render(<MenuSlotRenderer slot="header-nav" menuSlots={null} />);
        expect(container.innerHTML).toBe('');
    });

    it('returns null when slot has no assignments', () => {
        const { container } = render(
            <MenuSlotRenderer
                slot="header-nav"
                menuSlots={{ 'sidebar-nav': [makeSlotData({ slotName: 'sidebar-nav', menuId: 'menu-1' })] }}
            />,
        );
        expect(container.innerHTML).toBe('');
    });

    it('renders fallback when slot has no assignments', () => {
        render(
            <MenuSlotRenderer
                slot="header-nav"
                menuSlots={{}}
                fallback={<span data-testid="fallback">No menu</span>}
            />,
        );
        expect(screen.getByTestId('fallback')).toBeTruthy();
    });

    it('renders menu items for assigned slot', () => {
        const menuSlots: Record<string, ResolvedMenuSlotData[]> = {
            'header-nav': [makeSlotData({ slotName: 'header-nav', menuId: 'menu-1', renderType: 'sidebar' })],
        };
        render(<MenuSlotRenderer slot="header-nav" menuSlots={menuSlots} options={{ pathname: '/' }} />);
        expect(screen.getByText('Home')).toBeTruthy();
        expect(screen.getByText('About')).toBeTruthy();
    });

    it('uses renderType from slot assignment by default', () => {
        const menuSlots: Record<string, ResolvedMenuSlotData[]> = {
            'footer-nav': [makeSlotData({ slotName: 'footer-nav', menuId: 'menu-1', renderType: 'footer' })],
        };
        const { container } = render(
            <MenuSlotRenderer slot="footer-nav" menuSlots={menuSlots} options={{ pathname: '/' }} />,
        );
        // Footer renderer uses a flat horizontal <nav>
        expect(container.querySelector('nav')).toBeTruthy();
    });

    it('allows overriding renderType via prop', () => {
        const menuSlots: Record<string, ResolvedMenuSlotData[]> = {
            'header-nav': [makeSlotData({ slotName: 'header-nav', menuId: 'menu-1', renderType: 'sidebar' })],
        };
        const { container } = render(
            <MenuSlotRenderer
                slot="header-nav"
                menuSlots={menuSlots}
                renderType="navbar"
                options={{ pathname: '/' }}
            />,
        );
        // Navbar renderer renders a horizontal nav
        expect(container.querySelector('nav')).toBeTruthy();
    });

    it('wraps content in div when className is provided', () => {
        const menuSlots: Record<string, ResolvedMenuSlotData[]> = {
            'sidebar-nav': [makeSlotData({ slotName: 'sidebar-nav', menuId: 'menu-1' })],
        };
        const { container } = render(
            <MenuSlotRenderer
                slot="sidebar-nav"
                menuSlots={menuSlots}
                className="my-custom-class"
                options={{ pathname: '/' }}
            />,
        );
        const wrapper = container.querySelector('.my-custom-class');
        expect(wrapper).toBeTruthy();
    });

    it('renders multiple menus in the same slot', () => {
        const menuSlots: Record<string, ResolvedMenuSlotData[]> = {
            'sidebar-nav': [
                makeSlotData({ slotName: 'sidebar-nav', menuId: 'menu-1', sortOrder: 0 }),
                {
                    slotName: 'sidebar-nav',
                    menuId: 'menu-2',
                    renderType: 'sidebar',
                    sortOrder: 1,
                    menu: {
                        id: 'menu-2',
                        name: 'Secondary Menu',
                        slug: 'secondary',
                        type: 'sidebar',
                        items: [makeItem({ id: '10', name: 'Settings', link: '/settings' })],
                    },
                },
            ],
        };
        render(<MenuSlotRenderer slot="sidebar-nav" menuSlots={menuSlots} options={{ pathname: '/' }} />);
        // Items from both menus should render
        expect(screen.getByText('Home')).toBeTruthy();
        expect(screen.getByText('Settings')).toBeTruthy();
    });
});
