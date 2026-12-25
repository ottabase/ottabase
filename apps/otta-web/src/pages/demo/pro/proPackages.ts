// The Ottabase Pro packages, for the /demo/pro tour and the demo's "Pro" marks. No icons or UI here:
// the account menu imports this, so it stays a few bytes in the entry chunk.

/** The Pro sales page. */
export const PRO_URL = 'https://ottabase.com/pro';

export interface ProPackage {
    /** Package key, as in the app's package list once `otta add pro` installed it. */
    key: string;
    name: string;
    /** What it is, in one sentence. */
    summary: string;
    /** What it holds, three or four things. */
    holds: string[];
    /** Pages a signed-in visitor can use when the package is installed. Admin consoles are platform-only. */
    tryIt?: { label: string; path: string }[];
}

export const PRO_PACKAGES: ProPackage[] = [
    {
        key: 'beacon',
        name: 'Beacon',
        summary: 'A public status page for your app.',
        holds: [
            'Components that follow Tower, or that you set by hand',
            'Incidents with a timeline',
            'Planned maintenance',
            'Mail to everyone who subscribed',
        ],
        tryIt: [{ label: 'Open the status page', path: '/status' }],
    },
    {
        key: 'payport',
        name: 'PayPort',
        summary: 'Sell plans to the people and the organizations in your app.',
        holds: [
            'Checkout, and the webhooks behind it',
            'Trials, plan changes and licenses',
            'What each plan includes, and how much of it',
            'Mail at every step of a subscription',
        ],
        tryIt: [
            { label: 'See the plans (sandbox checkout)', path: '/plans' },
            { label: 'Your billing', path: '/billing' },
        ],
    },
    {
        key: 'helpdesk',
        name: 'Helpdesk',
        summary: 'A support inbox inside the app.',
        holds: [
            'Mail and in-app requests become tickets',
            "The customer's plan, beside the ticket",
            'The errors they ran into lately, there too',
        ],
        tryIt: [{ label: 'Open a support request', path: '/support' }],
    },
    {
        key: 'knowledge',
        name: 'Knowledge',
        summary: 'A help center that people can ask.',
        holds: [
            'Articles found by what they mean',
            'Questions asked in plain words, answered from the articles',
            'The articles an answer came from, by name',
        ],
        tryIt: [{ label: 'Ask the help center', path: '/help' }],
    },
    {
        key: 'privacy',
        name: 'Privacy',
        summary: 'Requests under the GDPR and the CCPA, dealt with in time.',
        holds: [
            'A queue that knows each deadline',
            'Every row a person owns, exported in one click',
            'Erasure that keeps the invoices',
            'All of it in the audit log',
        ],
        tryIt: [{ label: 'Export your data', path: '/my-data' }],
    },
    {
        key: 'blackbox',
        name: 'Blackbox',
        summary: 'Error tracking inside the app.',
        holds: [
            'Errors from the Worker and the browser',
            'Grouped into issues, with samples and hourly counts',
            'A message when one is new, or back again',
        ],
    },
    {
        key: 'workbench',
        name: 'Workbench',
        summary: 'The database inside the admin.',
        holds: [
            'Tables beside the models that own them',
            'Rows you can filter and edit',
            'A SQL console, read-only until you say otherwise',
            'Saved queries and exports',
        ],
    },
    {
        key: 'tower',
        name: 'Tower',
        summary: 'Every Ottabase app you run, on one board.',
        holds: [
            'Health, and scheduled tasks that fail',
            'The last backup of each',
            'Which one is behind on updates',
            'A month of history, and alerts',
        ],
    },
];

/** Keys of the Pro packages, for marking their pages in the account menu on a demo. */
export const PRO_PACKAGE_KEYS: ReadonlySet<string> = new Set(PRO_PACKAGES.map((pkg) => pkg.key));
