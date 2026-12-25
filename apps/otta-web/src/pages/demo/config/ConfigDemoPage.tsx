import { PACKAGES_ENABLED } from '@/ottabase/config/packages';
import { defineOttabaseConfig, ENV_KEYS, resolveConfigWithEnv, type OttabaseConfig } from '@ottabase/config';
import { cn, Input, Tag } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';

type Kind = 'text' | 'number' | 'boolean';

interface Setting {
    id: string;
    label: string;
    env: string;
    kind: Kind;
    read: (config: OttabaseConfig) => unknown;
}

const SETTINGS: Setting[] = [
    { id: 'appName', label: "The app's name", env: ENV_KEYS.APP_NAME, kind: 'text', read: (c) => c.appName },
    {
        id: 'pageSize',
        label: 'Rows on a page',
        env: ENV_KEYS.PAGE_SIZE_DEFAULT,
        kind: 'number',
        read: (c) => c.features.pagination.defaultPageSize,
    },
    {
        id: 'referrals',
        label: 'Referral links',
        env: ENV_KEYS.REFERRALS_ENABLED,
        kind: 'boolean',
        read: (c) => c.features.referrals.enabled,
    },
];

type Values = Record<string, string>;

/** What a person typed as the value a config file would hold. Undefined when it is empty or not that kind. */
export function asValue(kind: Kind, text: string): string | number | boolean | undefined {
    const value = text.trim();
    if (!value) return undefined;
    if (kind === 'text') return value;
    if (kind === 'number') return /^\d+$/.test(value) ? Number(value) : undefined;
    return value === 'true' ? true : value === 'false' ? false : undefined;
}

/** Defaults, then the file, then the environment: `defineOttabaseConfig` and `resolveConfigWithEnv` do the work. */
export function layers(file: Values, env: Values) {
    const value = (id: string) => asValue(SETTINGS.find((setting) => setting.id === id)!.kind, file[id] ?? '');
    const build = (typed: boolean) =>
        defineOttabaseConfig({
            appId: 'my-app',
            appName: ((typed && value('appName')) || 'My app') as string,
            features: typed
                ? {
                      ...(value('pageSize') !== undefined && {
                          pagination: { defaultPageSize: value('pageSize') as number },
                      }),
                      ...(value('referrals') !== undefined && {
                          referrals: { enabled: value('referrals') as boolean },
                      }),
                  }
                : {},
        } as Parameters<typeof defineOttabaseConfig>[0]);
    const environment = Object.fromEntries(SETTINGS.map((setting) => [setting.env, env[setting.id] ?? '']));
    const defaults = build(false);
    const withFile = build(true);
    return { defaults, withFile, resolved: resolveConfigWithEnv(withFile, environment) };
}

/**
 * Whether the environment settles this setting. Asked of the resolver and not guessed: over two files that disagree, an
 * environment that decides gives one answer. So `no`, `off` and `0` count, and a typo does not.
 */
export function envDecides(id: string, text: string): boolean {
    const setting = SETTINGS.find((entry) => entry.id === id)!;
    const [one, other] = { text: ['a', 'b'], number: ['1', '2'], boolean: ['true', 'false'] }[setting.kind];
    const read = (file: string) => setting.read(layers({ [id]: file }, { [id]: text }).resolved);
    return read(one) === read(other);
}

const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

export function ConfigDemoPage() {
    const [file, setFile] = useState<Values>({ appName: 'Fernhill', pageSize: '25', referrals: '' });
    const [env, setEnv] = useState<Values>({ appName: '', pageSize: '50', referrals: '' });
    const { defaults, resolved } = layers(file, env);
    const installed = Object.keys(PACKAGES_ENABLED).sort();

    const typed = (setting: Setting) => asValue(setting.kind, file[setting.id] ?? '');
    const code = `// ottabase.config.ts
export default defineOttabaseConfig({
    appId: 'my-app',
    appName: ${JSON.stringify(typed(SETTINGS[0]) ?? 'My app')},
    features: {${[
        typed(SETTINGS[1]) !== undefined ? `\n        pagination: { defaultPageSize: ${typed(SETTINGS[1])} },` : '',
        typed(SETTINGS[2]) !== undefined ? `\n        referrals: { enabled: ${typed(SETTINGS[2])} },` : '',
    ].join('')}
    },
});

// In the Worker, where the environment is known
const config = resolveConfigWithEnv(ottabaseConfig, env);`;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Three places can set a value: the default, your file, and the environment. The last one to speak wins." />

            <Stage title="Type in any cell, and see who wins" bleed code={code}>
                {/* A table from a tablet up; on a phone each setting is a block, so the winner is never off the screen */}
                <div>
                    <table className="w-full table-fixed text-left text-sm max-md:block">
                        <thead className="max-md:hidden">
                            <tr className="border-b">
                                <th scope="col" className="w-[11.5rem] px-5 py-4 font-medium text-muted-foreground">
                                    Setting
                                </th>
                                <th scope="col" className="px-3 py-4 font-medium text-muted-foreground">
                                    Default
                                </th>
                                <th scope="col" className="px-3 py-4 font-medium text-muted-foreground">
                                    Your file
                                </th>
                                <th scope="col" className="px-3 py-4 font-medium text-muted-foreground">
                                    The environment
                                </th>
                                <th scope="col" className="w-36 px-5 py-4 font-medium text-foreground">
                                    The app gets
                                </th>
                            </tr>
                        </thead>
                        <tbody className="max-md:block">
                            {SETTINGS.map((setting) => {
                                const won = setting.read(resolved);
                                const byEnv = envDecides(setting.id, env[setting.id] ?? '');
                                const byFile = !byEnv && typed(setting) !== undefined;
                                const winner = byEnv ? 2 : byFile ? 1 : 0;
                                const ignored = Boolean(env[setting.id]?.trim()) && !byEnv;
                                return (
                                    <tr
                                        key={setting.id}
                                        className="border-b align-top last:border-0 max-md:flex max-md:flex-col max-md:gap-1 max-md:p-5"
                                    >
                                        <th scope="row" className="px-5 py-5 font-medium max-md:p-0">
                                            {setting.label}
                                            <span className="mt-0.5 block truncate font-mono text-xs font-normal text-muted-foreground">
                                                {setting.env}
                                            </span>
                                        </th>
                                        <Cell label="Default" wins={winner === 0}>
                                            <span className="flex h-9 items-center font-mono text-[0.8125rem]">
                                                {show(setting.read(defaults))}
                                            </span>
                                        </Cell>
                                        <Cell label="Your file" wins={winner === 1}>
                                            <Input
                                                aria-label={`${setting.label} in your file`}
                                                className="font-mono text-[0.8125rem]"
                                                value={file[setting.id]}
                                                placeholder={setting.kind === 'boolean' ? 'true or false' : 'Not set'}
                                                onChange={(event) =>
                                                    setFile((current) => ({
                                                        ...current,
                                                        [setting.id]: event.target.value,
                                                    }))
                                                }
                                            />
                                        </Cell>
                                        <Cell label="The environment" wins={winner === 2}>
                                            <Input
                                                aria-label={`${setting.label} in the environment`}
                                                className="font-mono text-[0.8125rem]"
                                                value={env[setting.id]}
                                                placeholder={setting.kind === 'boolean' ? 'yes or no' : 'Not set'}
                                                onChange={(event) =>
                                                    setEnv((current) => ({
                                                        ...current,
                                                        [setting.id]: event.target.value,
                                                    }))
                                                }
                                            />
                                            {ignored && (
                                                <span className="mt-1.5 block text-xs text-muted-foreground">
                                                    Not a {setting.kind === 'number' ? 'number' : 'yes or no'}, so it is
                                                    ignored
                                                </span>
                                            )}
                                        </Cell>
                                        <td className="px-5 py-5 max-md:flex max-md:items-center max-md:justify-between max-md:gap-4 max-md:px-0 max-md:pb-0 max-md:pt-2">
                                            <span className="text-sm font-medium md:hidden">The app gets</span>
                                            <span
                                                key={show(won)}
                                                className="flex h-9 items-center truncate font-mono text-[0.9375rem] font-medium text-accent-foreground"
                                            >
                                                {show(won)}
                                            </span>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </Stage>

            <section
                aria-label="Packages"
                className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
            >
                <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1">
                        <h2 className="text-xl font-semibold tracking-[-0.03em]">What an app is made of is a list</h2>
                        <p className="max-w-[56ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                            Name a package once, and its tables, routes, scheduled tasks, menu entries and health checks
                            come with it. Take it out, and all but the tables go. Those stay until you drop them.
                        </p>
                    </div>
                    <div className="flex flex-col gap-2.5">
                        <h3 className="text-sm font-medium">{installed.length} in this app</h3>
                        <div className="flex flex-wrap gap-1.5">
                            {installed.map((name) => (
                                <Tag key={name} mono>
                                    {name}
                                </Tag>
                            ))}
                        </div>
                    </div>
                </div>
                <CodeBlock language="ts" code={PACKAGES} />
            </section>

            <Facts
                items={[
                    {
                        title: 'A typo never turns something off',
                        text: 'A yes-or-no variable that says neither is ignored, and your file decides. Try REFERRALS_ENABLED with "ture".',
                    },
                    {
                        title: 'Some things only the file decides',
                        text: 'The role a new account gets is never read from the environment, so changing it always goes through a review.',
                    },
                    {
                        title: 'Secrets stay out of it',
                        text: 'The file is committed. Keys live in the environment, and System readiness lists the ones that are missing.',
                    },
                ]}
            />
        </div>
    );
}

/** A layer's cell. The line under the value belongs to whichever layer wins, and is drawn there when that changes. */
function Cell({ label, wins, children }: { label: string; wins: boolean; children: React.ReactNode }) {
    return (
        <td
            className={cn(
                'px-3 py-5 transition duration-normal ease-theme max-md:grid max-md:grid-cols-[7.5rem_minmax(0,1fr)] max-md:items-center max-md:gap-x-3 max-md:px-0 max-md:py-1.5',
                !wins && 'text-muted-foreground',
            )}
        >
            {/* The column's name, where there is no column */}
            <span className="text-[0.8125rem] md:hidden">{label}</span>
            <div className="min-w-0">{children}</div>
            <span
                aria-hidden="true"
                className={cn(
                    'mt-2 block h-0.5 origin-left rounded-full bg-primary max-md:col-start-2 max-md:mt-1.5 transition-transform duration-slow ease-theme',
                    wins ? 'scale-x-100' : 'scale-x-0',
                )}
            />
            {wins && <span className="sr-only">This one is used</span>}
        </td>
    );
}

const PACKAGES = `// ottabase/packages.ts
export const PACKAGES = [
    corePackage,
    appPackage,
    createOttablogPackage({ mode: 'platform', routes: blogRoutes }),
    createShortlinksPackage({ routes: shortlinkRoutes }),
    invoicesPackage, // your own, in ottabase/packages/invoices
];

export const packages = createPackageRegistry<CloudflareEnv>({ packages: PACKAGES });

// Is one installed? Ask the registry
if (packages.has('ottablog')) { /* … */ }`;
