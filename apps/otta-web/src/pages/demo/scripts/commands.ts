/**
 * The pnpm scripts wired at the repo root for @ottabase/scripts' CLIs.
 *
 * They are not runnable with `npx <bin-name>`: @ottabase/scripts is no package's dependency (it is only invoked with
 * `pnpm --filter`), so pnpm never links its `bin` entries, and npx falls through to the public registry (404). Always go
 * through the `pnpm <name>` script. A test holds this list to the root package.json.
 */
export interface Command {
    name: string;
    /** What to type. `-- -y` answers the typed YES a cleanup asks for. */
    usage: string;
    what: string;
    /** What it changes: nothing, files on this machine, or the Cloudflare account. */
    touches: 'nothing' | 'machine' | 'cloudflare';
    more: string;
}

export const COMMAND_GROUPS: { title: string; note?: string; commands: Command[] }[] = [
    {
        title: 'While you work',
        commands: [
            {
                name: 'commands',
                usage: 'pnpm commands',
                what: 'List every command there is',
                touches: 'nothing',
                more: 'Reads package.json, so the list is never out of date. Add a word to filter it: pnpm commands clean.',
            },
            {
                name: 'dev:kill',
                usage: 'pnpm dev:kill',
                what: 'Free the dev ports',
                touches: 'machine',
                more: 'Stops whatever is listening on 3003 and 3004. It asks nothing first.',
            },
        ],
    },
    {
        title: 'Set up',
        commands: [
            {
                name: 'cf:login',
                usage: 'pnpm cf:login',
                what: 'Sign in to Cloudflare',
                touches: 'machine',
                more: 'Checks whether Wrangler is signed in, and opens the browser when it is not.',
            },
            {
                name: 'cf:setup',
                usage: 'pnpm cf:setup',
                what: 'Create the database, buckets and queues',
                touches: 'cloudflare',
                more: 'Asks which of the D1 databases, KV namespaces, R2 buckets and queues in wrangler.jsonc to create, then prints the IDs to keep as GitHub secrets. It does not change wrangler.jsonc.',
            },
            {
                name: 'cf:validate',
                usage: 'pnpm cf:validate',
                what: 'Check that they all exist',
                touches: 'nothing',
                more: 'Compares every resource named in wrangler.jsonc with your account and lists what does not match. It only reads.',
            },
            {
                name: 'env:secrets',
                usage: 'pnpm env:secrets',
                what: 'Fill in the local secrets',
                touches: 'machine',
                more: 'Writes development secrets to .env.local, using .env.example for the names. Values already there stay, so it is safe to run again.',
            },
        ],
    },
    {
        title: 'Clean up',
        note: 'These delete files in your working copy and never touch Cloudflare. Each asks you to type YES unless you pass -- -y.',
        commands: [
            {
                name: 'clean:cache',
                usage: 'pnpm clean:cache -- -y',
                what: 'Clear the build caches',
                touches: 'machine',
                more: 'Removes .turbo and node_modules/.cache/turbo. For when a build is stale after a dependency change.',
            },
            {
                name: 'clean:d1',
                usage: 'pnpm clean:d1 -- -y',
                what: 'Delete the local database',
                touches: 'machine',
                more: 'Removes the local D1 state under .wrangler/state.',
            },
            {
                name: 'clean:kv',
                usage: 'pnpm clean:kv -- -y',
                what: 'Delete the local KV',
                touches: 'machine',
                more: 'Removes the platform state cache, roles, queue counts and rate limits kept locally.',
            },
            {
                name: 'clean:state',
                usage: 'pnpm clean:state -- -y',
                what: 'Delete all local data',
                touches: 'machine',
                more: 'Local D1, KV and R2 together. Open /__bootstrap__ afterwards to set the app up again.',
            },
            {
                name: 'clean:all',
                usage: 'pnpm clean:all -- -y',
                what: 'Start over',
                touches: 'machine',
                more: 'Everything clean:state removes, plus the build caches and packages/*/dist. node_modules stays.',
            },
        ],
    },
];

export const COMMANDS = COMMAND_GROUPS.flatMap((group) => group.commands);

export const ROUTINES: { title: string; text: string; code: string }[] = [
    {
        title: 'The first time',
        text: 'From a fresh clone to resources that exist.',
        code: `pnpm cf:login
pnpm cf:setup
pnpm cf:validate
pnpm env:secrets`,
    },
    {
        title: 'Something is stale',
        text: 'Clear the caches and start the dev server clean.',
        code: `pnpm clean:cache -- -y
pnpm dev:kill
pnpm dev`,
    },
    {
        title: 'From the very beginning',
        text: 'Then open /__bootstrap__ to set the app up again.',
        code: `pnpm clean:all -- -y
pnpm build:pkg
pnpm dev`,
    },
];
