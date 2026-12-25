import type { LayoutConfig } from '@ottabase/ottalayout';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Issue #232: a layout whose navigation sits in the header must still offer it below md.
// jsdom applies no media queries, so "shown below md" is checked through the responsive classes
// on the button's ancestors. A real browser still has to measure it.

// ---------------------------------------------------------------------------
// Mocks (same setup as ConfigurableLayout.test.tsx)
// ---------------------------------------------------------------------------

const mockUseLocation = vi.fn().mockReturnValue({ pathname: '/' });

vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children, className, onClick, activeOptions: _match, ...props }: any) => (
        <a href={to} className={className} onClick={onClick} data-testid={`link-${to}`} {...props}>
            {children}
        </a>
    ),
    useLocation: () => mockUseLocation(),
    useNavigate: () => vi.fn(),
}));

const mockSession = { isAuthenticated: false, user: null, logout: vi.fn() };
vi.mock('@/lib/auth', () => ({
    useSession: () => mockSession,
    isAdminUser: () => false,
    isPlatformAdmin: () => false,
    isOrgAdmin: () => false,
}));

// The header's palette button needs the palette's provider; it is covered by the spotlight package.
vi.mock('@/components/CommandPalette', () => ({ CommandPaletteTrigger: () => null }));
vi.mock('@/components/LanguageSwitcher', () => ({
    LanguageSwitcher: () => <div data-testid="language-switcher" />,
}));
vi.mock('@/components/OrganizationSwitcher', () => ({
    OrganizationSwitcher: () => <div data-testid="org-switcher" />,
}));
// otta:begin referrals
vi.mock('@/components/ReferralTracker', () => ({
    ReferralTracker: () => null,
}));
// otta:end referrals
vi.mock('@/ottabase/config', () => ({
    APP_META: { appName: 'Test App', tagline: 'Test Tagline' },
    APP_ID: 'test-app',
    APP_NAME: 'Test App',
    MEDIA_LIBRARY_ENABLED: true,
    PACKAGES_ENABLED: { ottablog: true, shortlinks: true, referrals: true },
    PACKAGE_ACCOUNT_LINKS: [],
}));
vi.mock('@/ottabase/config/i18n.config', () => ({
    i18nConfig: { enabledLanguages: ['en'] },
}));
vi.mock('@ottabase/ui', async () => {
    // The phone menu is the real Sheet, so it opens, names itself and closes as in the app.
    const { Sheet, SheetContent, SheetTitle, SheetTrigger } =
        await import('../../../../../../packages/ui/components/ui/sheet');
    return {
        Sheet,
        SheetContent,
        SheetTitle,
        SheetTrigger,
        // Without a width every link fits, as in the real one
        OverflowList: ({ items, renderItem }: any) => (
            <div>
                {items.map((item: unknown, index: number) => (
                    <div key={index}>{renderItem(item, index)}</div>
                ))}
            </div>
        ),
        useLocalStorage: () => [undefined, vi.fn()],
        GlideMarker: () => null,
        useGlide: () => ({ current: null }),
        // The header-nav menu renderers (navbar, mega) call this for every item
        useClickOutside: () => undefined,
        cn: (...inputs: unknown[]) => inputs.filter(Boolean).join(' '),
        buttonVariants: () => '',
        Avatar: ({ children, className }: any) => <div className={className}>{children}</div>,
        AvatarFallback: ({ children }: any) => <span>{children}</span>,
        AvatarImage: ({ src }: any) => <img src={src} alt="" />,
        Button: React.forwardRef(({ children, asChild, variant, size, ...props }: any, ref: any) => (
            <button ref={ref} data-variant={variant} {...props}>
                {children}
            </button>
        )),
        ConfirmDialog: () => null,
        DarkModeToggle: (props: any) => <button data-testid="dark-mode-toggle" {...props} />,
        DropdownMenu: ({ children }: any) => <div data-testid="account-menu">{children}</div>,
        DropdownMenuTrigger: ({ children }: any) => <div>{children}</div>,
        DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
        DropdownMenuItem: ({ children, asChild, onSelect }: any) =>
            asChild ? children : <button onClick={onSelect}>{children}</button>,
        DropdownMenuLabel: ({ children }: any) => <div>{children}</div>,
        DropdownMenuSeparator: () => <hr />,
    };
});
vi.mock('@/lib/report-problem', () => ({
    canReportProblem: () => false,
    isReportable: () => false,
    reportProblem: () => undefined,
}));
vi.mock('lucide-react', () => ({
    ArrowUp: () => null,
    ChevronsUpDown: () => null,
    Images: () => null,
    MonitorSmartphone: () => null,
    LockKeyhole: () => null,
    PenLine: () => null,
    ShieldCheck: () => null,
    UserRound: () => null,
    LogIn: () => null,
    LogOut: () => null,
    Menu: () => null,
    X: () => null,
}));
vi.mock('@ottabase/ottaorm/client', () => ({
    useApiQuery: () => ({ data: null, isLoading: false }),
}));

// Brand config is per test: null, no slots bound, or some slots bound
let mockBrandConfig: { menuSlots?: Record<string, unknown[]> } | null = null;
vi.mock('@ottabase/brand-engine-react', () => ({
    useBrand: () => ({ config: mockBrandConfig, isLoading: false, error: null, refresh: vi.fn() }),
}));

import { ConfigurableLayout } from '../ConfigurableLayout';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A resolved slot as GET /api/brand returns it. Paths differ from getNavLinks() and from each other. */
function slot(slotName: string, renderType: string, items: Array<{ id: string; name: string; link: string }>) {
    return [
        {
            slotName,
            menuId: `menu-${slotName}`,
            renderType,
            sortOrder: 0,
            menu: {
                id: `menu-${slotName}`,
                name: slotName,
                slug: slotName,
                type: renderType,
                items: items.map((item, i) => ({ ...item, menuId: `menu-${slotName}`, sortOrder: i })),
            },
        },
    ];
}

const HEADER_NAV = slot('header-nav', 'navbar', [
    { id: 'h1', name: 'Pricing', link: '/pricing' },
    { id: 'h2', name: 'Customers', link: '/customers' },
]);
const MOBILE_NAV = slot('mobile-nav', 'sidebar', [
    { id: 'm1', name: 'Phone Shop', link: '/phone-shop' },
    { id: 'm2', name: 'Phone Help', link: '/phone-help' },
]);

function renderLayout(overrides: Partial<LayoutConfig>) {
    const config: LayoutConfig = {
        header: 'topbar',
        navigation: 'topbar',
        contentWidth: 'md',
        footer: false,
        density: 'comfy',
        ...overrides,
    };
    return render(
        <ConfigurableLayout config={config}>
            <div data-testid="outlet">Page Content</div>
        </ConfigurableLayout>,
    );
}

function header(): HTMLElement {
    const el = document.querySelector('header');
    if (!el) throw new Error('no <header> rendered');
    return el;
}

function menuButton() {
    return within(header()).queryByRole('button', { name: /open menu/i });
}

/** Class tokens of the element and every ancestor up to and including <header>. */
function tokensUpToHeader(el: HTMLElement): string[][] {
    const out: string[][] = [];
    for (let node: HTMLElement | null = el; node; node = node.parentElement) {
        out.push(Array.from(node.classList));
        if (node.tagName === 'HEADER') break;
    }
    return out;
}

/** The desktop header nav: the element that holds the header's links and is hidden below md. */
function desktopHeaderNav(): HTMLElement | null {
    return (
        Array.from(header().querySelectorAll<HTMLElement>('nav, div')).find(
            (el) => el.classList.contains('hidden') && el.classList.contains('md:flex'),
        ) ?? null
    );
}

function openDrawer() {
    const button = menuButton();
    expect(button, 'a menu button in the header').not.toBeNull();
    fireEvent.click(button!);
    return screen.getByRole('dialog');
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ConfigurableLayout phone navigation (issue #232)', () => {
    beforeEach(() => {
        mockBrandConfig = null;
        mockSession.isAuthenticated = false;
        mockSession.user = null;
        mockUseLocation.mockReturnValue({ pathname: '/' });
    });

    describe.each(['topbar', 'minimal'] as const)('header: %s, navigation: topbar', (headerVariant) => {
        it('should show a menu button at the start of the header below md, and hide it from md up', () => {
            renderLayout({ header: headerVariant, navigation: 'topbar' });
            const button = menuButton();
            expect(button, 'a menu button in the header').not.toBeNull();

            const tokens = tokensUpToHeader(button!);
            // Not inside the desktop-only nav or any other element hidden at small widths
            expect(tokens.some((t) => t.includes('hidden'))).toBe(false);
            // Hidden from md up, where the header shows the links inline
            expect(tokens.some((t) => t.includes('md:hidden'))).toBe(true);

            // At the start of the header: before the app name link
            const appName = within(header()).getByText('Test App');
            expect(button!.compareDocumentPosition(appName) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it('should open a drawer listing the default links, and close it when a link is chosen', () => {
            renderLayout({ header: headerVariant, navigation: 'topbar' });
            const drawer = openDrawer();
            expect(within(drawer).getByTestId('link-/')).toBeTruthy();
            expect(within(drawer).getByTestId('link-/blog')).toBeTruthy(); // otta:only ottablog
            expect(within(drawer).getByTestId('link-/changelog')).toBeTruthy(); // otta:only ottablog

            fireEvent.click(within(drawer).getByTestId('link-/'));
            expect(screen.queryByRole('dialog')).toBeNull();
        });

        it('should keep the desktop header nav for md and up', () => {
            renderLayout({ header: headerVariant, navigation: 'topbar' });
            const nav = desktopHeaderNav();
            expect(nav).not.toBeNull();
            expect(within(nav!).getByTestId('link-/blog')).toBeTruthy(); // otta:only ottablog
        });
    });

    describe('which links the drawer lists', () => {
        it('should list the mobile-nav menu when one is bound', () => {
            mockBrandConfig = { menuSlots: { 'header-nav': HEADER_NAV, 'mobile-nav': MOBILE_NAV } };
            renderLayout({ header: 'topbar', navigation: 'topbar' });
            const drawer = openDrawer();
            expect(within(drawer).getByText('Phone Shop')).toBeTruthy();
            expect(within(drawer).getByText('Phone Help')).toBeTruthy();
            expect(within(drawer).queryByText('Pricing')).toBeNull();
            expect(within(drawer).queryByTestId('link-/changelog')).toBeNull(); // otta:only ottablog
        });

        it('should list the header-nav menu when only header-nav is bound', () => {
            mockBrandConfig = { menuSlots: { 'header-nav': HEADER_NAV } };
            renderLayout({ header: 'topbar', navigation: 'topbar' });
            const drawer = openDrawer();
            expect(within(drawer).getByText('Pricing')).toBeTruthy();
            expect(within(drawer).getByText('Customers')).toBeTruthy();
            expect(within(drawer).queryByTestId('link-/changelog')).toBeNull(); // otta:only ottablog
        });

        it('should close the drawer when a link from a bound menu is chosen', () => {
            mockBrandConfig = { menuSlots: { 'header-nav': HEADER_NAV } };
            renderLayout({ header: 'topbar', navigation: 'topbar' });
            const drawer = openDrawer();

            const link = within(drawer).getByText('Pricing').closest('a');
            expect(link, 'the bound item is a link').not.toBeNull();
            fireEvent.click(link!);

            expect(screen.queryByRole('dialog')).toBeNull();
        });

        it('should list the default links when no menu slot is bound', () => {
            // GET /api/brand always sends menuSlots, as {} when nothing is bound
            mockBrandConfig = { menuSlots: {} };
            renderLayout({ header: 'minimal', navigation: 'topbar' });
            const drawer = openDrawer();
            expect(within(drawer).getByTestId('link-/')).toBeTruthy();
            expect(within(drawer).getByTestId('link-/blog')).toBeTruthy(); // otta:only ottablog
            expect(within(drawer).queryByText('Pricing')).toBeNull();
        });

        it('should keep the header-nav menu in the desktop header', () => {
            mockBrandConfig = { menuSlots: { 'header-nav': HEADER_NAV } };
            renderLayout({ header: 'topbar', navigation: 'topbar' });
            const nav = desktopHeaderNav();
            expect(nav).not.toBeNull();
            expect(within(nav!).getByText('Pricing')).toBeTruthy();
        });
    });

    describe('header: sidebar, navigation: topbar, which shows links only from a bound header-nav menu', () => {
        it('should give phones the menu button when a header-nav menu is bound', () => {
            mockBrandConfig = { menuSlots: { 'header-nav': HEADER_NAV } };
            renderLayout({ header: 'sidebar', navigation: 'topbar' });

            expect(within(desktopHeaderNav()!).getByText('Pricing')).toBeTruthy();
            const tokens = tokensUpToHeader(menuButton()!);
            expect(tokens.some((t) => t.includes('md:hidden'))).toBe(true);
            expect(within(openDrawer()).getByText('Pricing')).toBeTruthy();
        });

        it('should add no menu button when no menu is bound: the header has no links at any width', () => {
            renderLayout({ header: 'sidebar', navigation: 'topbar' });
            expect(desktopHeaderNav()).toBeNull();
            expect(menuButton()).toBeNull();
        });
    });

    describe('layouts this does not change', () => {
        it('should show the drawer button at every width for navigation: drawer', () => {
            renderLayout({ header: 'topbar', navigation: 'drawer' });
            const button = menuButton();
            expect(button).not.toBeNull();
            const tokens = tokensUpToHeader(button!);
            expect(tokens.some((t) => t.includes('hidden') || t.includes('md:hidden'))).toBe(false);
        });

        it('should list the mobile-nav menu in the drawer for navigation: drawer', () => {
            mockBrandConfig = { menuSlots: { 'mobile-nav': MOBILE_NAV } };
            renderLayout({ header: 'topbar', navigation: 'drawer' });
            const drawer = openDrawer();
            expect(within(drawer).getByText('Phone Shop')).toBeTruthy();
        });

        it('should add no header menu button for navigation: sidebar, whose strip serves phones', () => {
            renderLayout({ header: 'topbar', navigation: 'sidebar' });
            expect(menuButton()).toBeNull();
            expect(document.querySelector('aside nav [data-testid="link-/blog"]')).toBeTruthy(); // otta:only ottablog
        });

        it('should add no header menu button for navigation: none', () => {
            renderLayout({ header: 'minimal', navigation: 'none' });
            expect(menuButton()).toBeNull();
        });
    });
});
