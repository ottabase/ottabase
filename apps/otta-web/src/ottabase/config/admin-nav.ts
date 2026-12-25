/**
 * Admin Navigation – Single Source of Truth
 *
 * One typed array drives BOTH:
 *   - The admin sidebar (apps/otta-web/src/components/admin/AdminLayout.tsx)
 *   - The admin overview cards (apps/otta-web/src/pages/admin/AdminIndexPage.tsx)
 *
 * To add a new admin page for the APP: add a single entry to ADMIN_NAV_GROUPS,
 * then register the route in apps/otta-web/src/router.tsx.
 *
 * A PACKAGE's admin pages come from its client descriptor (src/ottabase/config/packages.ts)
 * and are merged into their nav group below; neither this file nor router.tsx is edited.
 */

import { MEDIA_LIBRARY_ENABLED } from '@/ottabase/config';
import { PACKAGE_ADMIN_PAGES, PACKAGES_ENABLED } from '@/ottabase/config/packages';
import type { AdminPageContribution } from '@ottabase/kernel/client';
import { IconMenu2 } from '@tabler/icons-react';
import {
    Activity,
    BarChart3,
    BookOpen,
    Building2,
    Clock,
    Database,
    Eye,
    FileText,
    Gem,
    HeartHandshake,
    Image as ImageIcon,
    Inbox,
    LayoutTemplate, // otta:only ottalanding
    Layers,
    Layout,
    Link2, // otta:only shortlinks
    Mail,
    Megaphone, // otta:only ottablog
    Palette,
    Power,
    RefreshCw,
    Rocket,
    Sparkles, // otta:only ottaai
    Server,
    Table2,
    Settings, // otta:only ottablog
    Shield,
    ShieldCheck,
    ShieldEllipsis,
    UserCog,
    Users,
    type LucideIcon,
} from 'lucide-react';

export type AdminNavIcon = LucideIcon | typeof IconMenu2;

/**
 * Which admin capability a page needs. `platform` = SaaS control plane (system-scoped platform
 * admin only); `org` = own-tenant administration (org admins, and platform owners). Defaults to
 * `platform` when omitted (fail-safe: hide from org admins unless explicitly opted in).
 */
export type AdminNavScope = 'platform' | 'org';

export interface AdminNavItem {
    /** Display title in sidebar + cards. */
    title: string;
    /** Long description for the overview card. */
    description: string;
    /** Target route. Internal unless `external` is true. */
    href: string;
    /** Icon component (lucide or tabler). */
    icon: AdminNavIcon;
    /** Capability required to see this item. Defaults to 'platform'. */
    scope?: AdminNavScope;
    /** Set true for `/api/*` style links opened in a new tab. */
    external?: boolean;
    /**
     * Visible only when this package is installed (skip if undefined).
     *
     * Installed, not licensed: a Premium Package's page still renders with its license lapsed,
     * with its upsell, because hiding it would leave the operator no route to the screen that
     * fixes it.
     */
    requiresPackage?: string;
    /** Visible only when MEDIA_LIBRARY_ENABLED is true. */
    requiresMediaLibrary?: boolean;
    /** A Premium Package's page: the sidebar entry carries a lock. */
    premium?: boolean;
    /**
     * This page is a tab of the page at that address: the sidebar shows the page, and the palette, the overview and the
     * sidebar's filter still find the tab by its name.
     */
    tabOf?: string;
}

/** A package's admin page (its client descriptor), as a nav item. */
function packagePageNavItem(page: AdminPageContribution & { pkg: string }): AdminNavItem {
    return {
        title: page.title,
        description: page.description,
        href: page.path,
        icon: page.icon as AdminNavIcon,
        scope: page.scope,
        requiresPackage: page.pkg,
        premium: page.premium,
    };
}

export interface AdminNavGroup {
    /** Stable id used by sidebar for active-group detection (matches URL segment). */
    id:
        | 'overview'
        | 'customers'
        | 'observe'
        | 'content'
        | 'growth'
        | 'infrastructure'
        | 'access'
        | 'security'
        | 'appearance';
    label: string;
    icon: AdminNavIcon;
    items: AdminNavItem[];
}

/**
 * Master admin nav. Order here = order in sidebar + cards.
 * brandEngine and ottamenu are core (always enabled) — no `requiresPackage`.
 */
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
    {
        // Who needs you: filled by packages (billing, support, privacy requests). Empty, it is dropped.
        id: 'customers',
        label: 'Customers',
        icon: HeartHandshake,
        items: [],
    },
    {
        // Is anything broken: readiness here, alerts and the monitoring packages join it.
        id: 'observe',
        label: 'Observe',
        icon: Eye,
        items: [
            {
                title: 'System readiness',
                description: 'What is set, what is missing, what fails',
                href: '/admin/infrastructure/readiness',
                icon: Activity,
            },
        ],
    },
    {
        id: 'content',
        label: 'Content',
        icon: BookOpen,
        items: [
            // otta:begin ottalanding
            {
                title: 'Landing site',
                description: 'The public site, page by page',
                href: '/admin/content/landing',
                icon: LayoutTemplate,
                requiresPackage: 'ottalanding',
            },
            // otta:end ottalanding
            // otta:begin ottablog
            {
                title: 'Posts',
                description: 'Articles, thoughts, journals and news',
                href: '/admin/content/blog',
                icon: FileText,
                scope: 'org',
                requiresPackage: 'ottablog',
            },
            {
                title: 'Changelog',
                description: 'What changed, told to the people using it',
                href: '/admin/content/changelog',
                icon: Megaphone,
                scope: 'org',
                requiresPackage: 'ottablog',
            },
            {
                title: 'Blog settings',
                description: 'Its theme, languages and plugins',
                href: '/admin/content/blog/settings',
                tabOf: '/admin/content/blog',
                icon: Settings,
                requiresPackage: 'ottablog',
            },
            // otta:end ottablog
            {
                title: 'Media library',
                description: 'Every upload, with its details',
                href: '/admin/content/media',
                icon: ImageIcon,
                scope: 'org',
                requiresMediaLibrary: true,
            },
        ],
    },
    {
        id: 'growth',
        label: 'Growth',
        icon: Rocket,
        items: [
            {
                title: 'Analytics',
                description: 'Views, clicks and where they came from',
                href: '/admin/growth/analytics',
                icon: BarChart3,
            },
            // otta:begin shortlinks
            {
                title: 'Shortlinks',
                description: 'Short addresses that count their clicks',
                href: '/admin/growth/shortlinks',
                icon: Link2,
                requiresPackage: 'shortlinks',
            },
            // otta:end shortlinks
            // otta:begin ottaai
            {
                title: 'AI providers',
                description: 'Whose key each AI feature uses',
                href: '/admin/growth/ai-providers',
                icon: Sparkles,
                scope: 'org',
                requiresPackage: 'ottaai',
            },
            // otta:end ottaai
            {
                // Always listed, even with nothing installed: it is the control plane for paid
                // add-ons, and an operator handed a license key needs somewhere to put it.
                title: 'Premium packages',
                description: 'Licenses, and where to enter a key',
                href: '/admin/growth/premium',
                icon: Gem,
            },
        ],
    },
    {
        id: 'infrastructure',
        label: 'Infrastructure',
        icon: Server,
        items: [
            {
                title: 'CrudHub',
                description: 'Browse and edit any model',
                href: '/admin/crudhub',
                icon: Table2,
                scope: 'org',
            },
            {
                title: 'Database',
                description: 'Tables and rows, as they are',
                href: '/admin/infrastructure/database',
                icon: Database,
            },
            {
                title: 'Migrations',
                description: 'Bring the database up to the code',
                href: '/admin/infrastructure/migrations',
                icon: RefreshCw,
            },
            {
                title: 'Queues',
                description: 'Background jobs, and the ones that failed',
                href: '/admin/infrastructure/queues',
                icon: Layers,
            },
            {
                title: 'Scheduled tasks',
                description: 'What runs on a clock, and when next',
                href: '/admin/infrastructure/cron',
                icon: Clock,
            },
            {
                title: 'Dev mail',
                description: 'Mail caught before it left',
                href: '/admin/infrastructure/dev-mail',
                icon: Inbox,
            },
            {
                title: 'Email',
                description: 'Who sends the mail, and a test',
                href: '/admin/infrastructure/email',
                icon: Mail,
            },
            // otta:begin ottaai
            {
                title: 'AI gateway',
                description: 'Models, limits and spend',
                href: '/admin/infrastructure/ai',
                icon: Sparkles,
                requiresPackage: 'ottaai',
            },
            // otta:end ottaai
        ],
    },
    {
        id: 'access',
        label: 'Access',
        icon: ShieldEllipsis,
        items: [
            {
                title: 'Users',
                description: 'Everyone with an account',
                href: '/admin/access/users',
                icon: Users,
            },
            {
                title: 'Organizations',
                description: 'Workspaces, members and invitations',
                href: '/admin/access/organizations',
                icon: Building2,
                scope: 'org',
            },
            {
                title: 'Roles and permissions',
                description: 'Who may do what',
                href: '/admin/access/rbac',
                icon: UserCog,
            },
        ],
    },
    {
        id: 'security',
        label: 'Security',
        icon: Shield,
        items: [
            {
                title: 'Audit log',
                description: 'Who did what, and when',
                href: '/admin/security/audit',
                icon: FileText,
                scope: 'org',
            },
            {
                title: 'Row-level security',
                description: 'Prove that customers stay apart',
                href: '/admin/security/rls',
                icon: ShieldCheck,
            },
            {
                title: 'Kill switches',
                description: 'Read-only or closed, in one move',
                href: '/admin/security/kill-switches',
                icon: Power,
            },
        ],
    },
    {
        id: 'appearance',
        label: 'Appearance',
        icon: Palette,
        items: [
            {
                title: 'Brand kits',
                description: 'Colour, type and shape for the whole app',
                href: '/admin/appearance/brand-kits',
                icon: Layout,
            },
            {
                title: 'Layouts',
                description: 'Which frame each address gets',
                href: '/admin/appearance/layouts',
                icon: Layers,
            },
            {
                title: 'Menus',
                description: 'What the navigation offers',
                href: '/admin/appearance/menus',
                icon: IconMenu2,
            },
        ],
    },
];

// Package admin pages, each into the group its descriptor names. A group id that does not
// exist (a typo, or a package newer than this nav) is reported and the page kept reachable.
for (const page of PACKAGE_ADMIN_PAGES) {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.id === page.group);
    if (!group) {
        // Said loudly, not thrown: this runs when the module loads, and a throw here takes the
        // whole admin down for one package's descriptor (a typo, or a package newer than this
        // app's nav). The page stays reachable under Infrastructure until the group is fixed.
        console.error(
            `[admin-nav] Package "${page.pkg}" places "${page.path}" in unknown nav group "${page.group}"; listed under Infrastructure.`,
        );
        ADMIN_NAV_GROUPS.find((candidate) => candidate.id === 'infrastructure')?.items.push(packagePageNavItem(page));
        continue;
    }
    group.items.push(packagePageNavItem(page));
}

export interface AdminNavCapabilities {
    /** System-scoped platform admin — sees the control plane. */
    isPlatformAdmin: boolean;
    /** Org admin (includes platform owners) — sees own-tenant sections. */
    isOrgAdmin: boolean;
}

/**
 * Returns admin nav with package/feature AND capability gates applied; empty groups are dropped.
 * A `platform` item shows only to platform admins; an `org` item shows to org admins (and platform
 * owners, since `isOrgAdmin` is true for them). Pass the caller's capabilities so an org admin sees
 * only their own sections instead of a wall of control-plane pages that would 403.
 */
export function getEnabledAdminNav(caps: AdminNavCapabilities): AdminNavGroup[] {
    return ADMIN_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => {
            if (item.requiresMediaLibrary && !MEDIA_LIBRARY_ENABLED) return false;
            if (item.requiresPackage && !PACKAGES_ENABLED[item.requiresPackage]) return false;
            const scope = item.scope ?? 'platform';
            if (scope === 'platform' && !caps.isPlatformAdmin) return false;
            if (scope === 'org' && !caps.isOrgAdmin) return false;
            return true;
        }),
    })).filter((group) => group.items.length > 0);
}
