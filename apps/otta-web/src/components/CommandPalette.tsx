import { isOrgAdmin, isPlatformAdmin, useSession } from '@/lib/auth';
import { getEnabledAdminNav } from '@/ottabase/config/admin-nav';
import { useAccountLinks } from '@/ottabase/components/layout/AccountMenu';
import { getNavLinks } from '@/ottabase/components/layout/layout.constants';
import { DEMO_ITEMS } from '@/pages/demo/demoItems'; // otta:only demo
import { PACKAGES_ENABLED } from '@/ottabase/config'; // otta:only ottablog
import { api } from '@/lib/api'; // otta:only ottablog
import { useSpotlight, useSpotlightResults, type SpotlightResult } from '@ottabase/spotlight';
import { useSpotlightSource } from '@ottabase/spotlight'; // otta:only ottablog
import { cn, Kbd } from '@ottabase/ui';
import { formatDateForUser } from '@ottabase/utils/timezone'; // otta:only ottablog
import { useQueryClient } from '@tanstack/react-query'; // otta:only ottablog
import { useNavigate } from '@tanstack/react-router';
import { CornerDownRight, LogIn, Search, SunMoon, UserPlus } from 'lucide-react';
import { BookOpen, Package } from 'lucide-react'; // otta:only demo
import { Newspaper } from 'lucide-react'; // otta:only ottablog
import { useAppBrand } from '@/hooks/useAppBrand';
import { useTheme } from 'next-themes';
import { memo, useMemo } from 'react';
import { useEffect, useState } from 'react'; // otta:only demo
import { useCallback } from 'react'; // otta:only ottablog

// otta:begin demo
/** Every page of the docs by name. Loaded the first time the palette opens: no page waits for a list it may never show. */
async function docsEntries(go: (to: string) => () => void): Promise<SpotlightResult[]> {
    const [{ GUIDES, PACKAGES }, { default: index }] = await Promise.all([
        import('@/pages/docs/docs-outline'),
        import('virtual:package-index'),
    ]);
    const what = new Map(index.map((pkg) => [pkg.name, pkg.what]));
    const guides = GUIDES.flatMap(({ group, pages }) =>
        pages.map(
            (page): SpotlightResult => ({
                id: `guide:${page.slug}`,
                label: page.title ?? page.slug,
                description: page.description,
                group: 'Guides',
                icon: <BookOpen />,
                keywords: [group, page.slug.replace(/-/g, ' '), 'docs'],
                onSelect: go(`/docs/guides/${page.slug}`),
            }),
        ),
    );
    const packages = PACKAGES.flatMap(({ group, pages }) =>
        pages.map(
            ({ slug }): SpotlightResult => ({
                id: `package:${slug}`,
                label: slug,
                description: what.get(slug),
                group: 'Packages',
                icon: <Package />,
                keywords: [`@ottabase/${slug}`, group, 'manual', 'docs'],
                onSelect: go(`/docs/packages/${slug}`),
            }),
        ),
    );
    return [...guides, ...packages];
}

/** The docs' entries, from the first opening on. A list that did not arrive is asked for again at the next one. */
function useDocsEntries(go: (to: string) => () => void): SpotlightResult[] {
    const { open } = useSpotlight();
    const [entries, setEntries] = useState<SpotlightResult[]>([]);
    const missing = open && entries.length === 0;
    useEffect(() => {
        if (!missing) return;
        let here = true;
        docsEntries(go).then(
            (found) => here && setEntries(found),
            () => {},
        );
        return () => {
            here = false;
        };
    }, [missing, go]);
    return entries;
}
// otta:end demo

// otta:begin ottablog
interface FoundPost {
    id: string;
    slug: string;
    title?: string | null;
    blurbText?: string | null;
    excerpt?: string | null;
    publishedAt?: string | number | null;
}

/** Finds posts by the words in them, through the blog's own public list. Newer typing stops the request that is out. */
function usePostSearch() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    return useCallback(
        async (words: string, signal?: AbortSignal): Promise<SpotlightResult[]> => {
            if (!PACKAGES_ENABLED.ottablog || words.length < 2) return [];
            const queryKey = ['posts', 'palette', words];
            signal?.addEventListener('abort', () => void queryClient.cancelQueries({ queryKey, exact: true }));
            const { data } = await queryClient.fetchQuery({
                queryKey,
                queryFn: ({ signal: stop }) =>
                    api<{ data: FoundPost[] }>(`/api/blog/posts?perPage=5&search=${encodeURIComponent(words)}`, {
                        signal: stop,
                    }),
                staleTime: 60_000,
                // The rest of the palette still answers: nothing to tell anybody
                meta: { errorPresentation: 'silent' },
            });
            return data.map((post) => ({
                id: `post:${post.id}`,
                label: post.title || post.blurbText?.split('\n')[0].slice(0, 80) || 'A thought',
                description: post.excerpt ?? undefined,
                group: 'Blog',
                icon: <Newspaper />,
                hint: formatDateForUser(post.publishedAt, 'date') || undefined,
                onSelect: () => void navigate({ to: '/blog/$slug', params: { slug: post.slug } }),
            }));
        },
        [queryClient, navigate],
    );
}
// otta:end ottablog

/**
 * Fills the palette with everything this app has a page for: the public pages, the person's own, every admin page they
 * may open (the same list as the sidebar), the docs, the demos and the blog's posts, and a few actions. Renders nothing;
 * it sits inside the router because the palette itself does not. A new nav link, admin page, guide, package or demo shows
 * up here without touching this file.
 */
export const AppCommands = memo(function AppCommands() {
    const navigate = useNavigate();
    const { user, isAuthenticated } = useSession();
    const { resolvedTheme, setTheme } = useTheme();
    const { canSwitchScheme } = useAppBrand();
    const account = useAccountLinks();
    const go = useMemo(() => (to: string) => () => void navigate({ to: to as never }), [navigate]);

    const results = useMemo<SpotlightResult[]>(() => {
        const pages = getNavLinks().map(
            (link): SpotlightResult => ({
                id: `page:${link.to}`,
                label: link.label,
                group: 'Pages',
                icon: <CornerDownRight />,
                suggested: true,
                fallback: link.to !== '/',
                onSelect: go(link.to),
            }),
        );
        const own = isAuthenticated
            ? account.flat().map(
                  (link): SpotlightResult => ({
                      id: `you:${link.to}`,
                      label: link.label,
                      group: 'Your account',
                      icon: <link.icon />,
                      suggested: true,
                      onSelect: go(link.to),
                  }),
              )
            : [];
        const admin = getEnabledAdminNav({ isPlatformAdmin: isPlatformAdmin(user), isOrgAdmin: isOrgAdmin(user) })
            .flatMap((group) => group.items.map((item) => ({ group, item })))
            .filter(({ item }) => !item.external)
            .map(
                ({ group, item }): SpotlightResult => ({
                    id: `admin:${item.href}`,
                    label: item.title,
                    description: item.description,
                    group: 'Admin',
                    icon: <item.icon />,
                    keywords: [group.label],
                    hint: group.label,
                    onSelect: go(item.href),
                }),
            );
        const actions: SpotlightResult[] = [
            ...(canSwitchScheme
                ? [
                      {
                          id: 'action:theme',
                          label: resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
                          group: 'Actions',
                          icon: <SunMoon />,
                          keywords: ['theme', 'dark', 'light', 'appearance'],
                          suggested: true,
                          onSelect: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
                      },
                  ]
                : []),
            ...(isAuthenticated
                ? []
                : [
                      {
                          id: 'action:login',
                          label: 'Sign in',
                          group: 'Actions',
                          icon: <LogIn />,
                          keywords: ['log in', 'login', 'account'],
                          suggested: true,
                          onSelect: go('/login'),
                      },
                      {
                          id: 'action:register',
                          label: 'Create account',
                          group: 'Actions',
                          icon: <UserPlus />,
                          keywords: ['sign up', 'register', 'new'],
                          suggested: true,
                          onSelect: go('/register'),
                      },
                  ]),
        ];
        // otta:begin demo
        const demos = DEMO_ITEMS.map(
            (item): SpotlightResult => ({
                id: `demo:${item.to}`,
                label: item.label,
                description: item.description,
                group: 'Demos',
                icon: <item.icon />,
                keywords: ['demo', ...(item.pkg ? [`@ottabase/${item.pkg}`] : [])],
                onSelect: go(item.to),
            }),
        );
        // otta:end demo
        return [
            ...pages,
            ...own,
            ...admin,
            ...demos, // otta:only demo
            ...actions,
        ];
    }, [go, user, isAuthenticated, account, resolvedTheme, setTheme, canSwitchScheme]);

    useSpotlightResults('app', results);
    useSpotlightResults('docs', useDocsEntries(go)); // otta:only demo
    useSpotlightSource('posts', usePostSearch()); // otta:only ottablog
    return null;
});

const isApple = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform ?? '');

/**
 * The way into the palette. In the header a search field on wide screens and an icon where there is no room for one;
 * `wide` is the field at any width, for the phone menu.
 */
export function CommandPaletteTrigger({
    wide = false,
    onOpen,
    className,
}: {
    wide?: boolean;
    /** Runs just before it opens: the phone menu closes itself. */
    onOpen?: () => void;
    className?: string;
}) {
    const { setOpen } = useSpotlight();
    return (
        <button
            type="button"
            onClick={() => {
                onOpen?.();
                setOpen(true);
            }}
            aria-label="Search and jump to a page"
            aria-keyshortcuts={isApple ? 'Meta+K' : 'Control+K'}
            className={cn(
                'group flex items-center gap-2 rounded-md text-sm text-muted-foreground transition duration-fast ease-theme hover:text-foreground',
                wide
                    ? 'h-10 w-full border bg-card px-3 shadow-xs hover:border-input'
                    : 'h-8 px-2 xl:w-52 xl:border xl:bg-card xl:px-2.5 xl:shadow-xs xl:hover:border-input',
                className,
            )}
        >
            <Search className="draw-line size-4 shrink-0" />
            <span className={wide ? undefined : 'hidden xl:inline'}>Search</span>
            <Kbd className={cn('ml-auto hidden xl:inline-flex', wide && 'xl:hidden')}>{isApple ? '⌘K' : 'Ctrl K'}</Kbd>
        </button>
    );
}
