/*
 * How the docs are arranged: which pages stand together, in what order, under what name. The files say what they say;
 * this is only the contents list. A file that is not named here still appears, after the ones that are.
 */

export interface OutlineEntry {
    /** The page's slug: a guide's file name in lower case with dashes, a package's folder */
    slug: string;
    /** What the rail calls it. A guide's own title is often a sentence; this is the short form. */
    title?: string;
    description?: string;
}

export type Outline = { group: string; pages: OutlineEntry[] }[];

export const GUIDES: Outline = [
    {
        group: 'Start here',
        pages: [
            {
                slug: 'quickstart',
                title: 'Quickstart',
                description: 'From a clone to a running app, with an owner account, in about five minutes.',
            },
            {
                slug: 'index',
                title: 'What Ottabase is',
                description: 'The packages, the apps and how they fit together.',
            },
            {
                slug: 'building-on-ottabase',
                title: 'Build your app on Ottabase',
                description: 'What is yours, what is the framework’s, and how to keep pulling updates.',
            },
            {
                slug: 'new-app',
                title: 'Start a new app',
                description: 'Every step from choosing a template to the first deploy from CI.',
            },
            {
                slug: 'recommended-supported-possible',
                title: 'The recommended way',
                description: 'One canonical path for each job, and what else works.',
            },
            {
                slug: 'solo-founder-saas-guide',
                title: 'A SaaS on your own',
                description: 'One feature from the table to the page, with roles, plans and tests.',
            },
        ],
    },
    {
        group: 'Build',
        pages: [
            {
                slug: 'design-system',
                title: 'Design system',
                description: 'Tokens, components, words and navigation, and the checks a screen has to pass.',
            },
            {
                slug: 'rbac-multi-tenant-guide',
                title: 'Roles and tenants',
                description: 'Who may do what, in which organization, and how a tenant’s rows stay its own.',
            },
            {
                slug: 'api-pagination',
                title: 'Pagination',
                description: 'The one format every list endpoint answers in.',
            },
            {
                slug: 'cache-keys',
                title: 'Cache keys',
                description: 'Keys that cannot collide across organizations, users and apps.',
            },
            {
                slug: 'timezone-guide',
                title: 'Time zones',
                description: 'Store in UTC, show in the reader’s own time.',
            },
            {
                slug: 'agent-access',
                title: 'Agent access',
                description: 'Let Claude, ChatGPT, Cursor or a script work with your app’s records.',
            },
            {
                slug: 'referral-system',
                title: 'Referrals',
                description: 'First-touch attribution, from the click to the sign-up.',
            },
            { slug: 'testing', title: 'Testing', description: 'Vitest across the monorepo, with Cloudflare mocked.' },
            {
                slug: 'package-creation-guide',
                title: 'Make a package',
                description: 'The skeleton a new workspace package starts from.',
            },
            {
                slug: 'premium-packages',
                title: 'Premium packages',
                description: 'Install, build, license and sell an add-on.',
            },
        ],
    },
    {
        group: 'Deploy',
        pages: [
            {
                slug: 'cloudflare-configuration-guide',
                title: 'Set up Cloudflare',
                description: 'The bindings, databases, buckets and secrets an app needs.',
            },
            {
                slug: 'cloudflare-deploy',
                title: 'Deploy to Workers',
                description: 'Once by hand, then from CI on every push.',
            },
            {
                slug: 'cloudflare-features',
                title: 'Cloudflare features',
                description: 'D1, KV, R2, queues and the rest, from the code’s side.',
            },
            { slug: 'releases', title: 'Releases', description: 'Versions, the release flow and hotfixes.' },
        ],
    },
];

/** What most people come for, in the order they do it. The first page of each is where to begin. */
export const JOBS: { title: string; text: string; pages: [first: string, ...then: string[]] }[] = [
    {
        title: 'Run it here',
        text: 'From a clone to a running app with your own account, in about five minutes. You do not need Cloudflare yet.',
        pages: ['quickstart', 'index', 'recommended-supported-possible'],
    },
    {
        title: 'Make it yours',
        text: 'Start an app from the template, add your own records and pages, and go on taking the updates.',
        pages: ['new-app', 'building-on-ottabase', 'solo-founder-saas-guide'],
    },
    {
        title: 'Put it online',
        text: 'Create what the app needs at Cloudflare, deploy it once by hand, then let every push do it.',
        pages: ['cloudflare-configuration-guide', 'cloudflare-deploy', 'releases'],
    },
];

const names = (group: string, slugs: string): Outline[number] => ({
    group,
    pages: slugs.split(' ').map((slug) => ({ slug })),
});

export const PACKAGES: Outline = [
    names(
        'Interface',
        'ui ui-tailwind ui-datatable forms charts ottaselect ottadate ottamenu ottalayout spotlight ui-code-highlight ui-cropper ui-mantine',
    ),
    names('Brand', 'brand-engine brand-engine-react og i18n'),
    names('Content', 'ottablog ottaeditor ottarenderer ottalanding comments medialibrary ottaupload legal docs'),
    names('Data', 'ottaorm db state audit vault'),
    names('People and access', 'auth rbac apikeys referrals'),
    names('Plans', 'flags meter premium'),
    names('Messages', 'email postmaster notifications alerts webhooks'),
    names('AI and agents', 'ottaai mcp oauth-server discover context'),
    names('Cloudflare', 'cf ottarouter queue cron analytics cf-realtime cf-pdf screenshot shortlinks fleet'),
    names('Foundations', 'kernel api events config logger utils cli scripts hello-world'),
];
