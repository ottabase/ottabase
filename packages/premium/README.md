# @ottabase/premium

Lets a package ask for a license: you sign keys, the app checks them without calling you, and paid routes and pages stay
closed without one. Reach for it when you sell an add-on for Ottabase apps.

[Premium packages](../../docs/PREMIUM_PACKAGES.md) is the guide, for those who install an add-on and those who make one.
This manual is about the parts it is built from. To sell plans to your own customers, use
[`@ottabase/flags`](../flags/README.md).

## Install

Apps made from the `web` and `worker` templates have it, with the API. The admin page is in `web` apps. Without a
premium package in the list it does nothing. In a package of your own, add it to the dependencies:

```json
{ "dependencies": { "@ottabase/premium": "workspace:*" } }
```

## Quick example

A manifest with a price on it:

```typescript
import { definePremiumPackage } from '@ottabase/premium';

export const reportsPackage = definePremiumPackage<CloudflareEnv>({
    key: 'reports',
    name: 'Scheduled reports',
    version: '1.0.0',
    purchaseUrl: 'https://acme.example/pricing',
    licensePublicKey: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE…',
    features: ['reports.export'],
    freeFeatures: ['reports.view'],
    freeLimits: { reports: 1 },
});
```

List it in `ottabase/packages.ts` as you would any other. The guide goes on from here:
[routes and their gate](../../docs/PREMIUM_PACKAGES.md#build-one),
[making licenses](../../docs/PREMIUM_PACKAGES.md#make-licenses) and
[where a customer puts the key](../../docs/PREMIUM_PACKAGES.md#where-the-license-goes).

## Check on the server

```typescript
import { requirePremiumFeature, requirePremiumLimit } from '@ottabase/premium/server';

const denied = await requirePremiumFeature(premium, env, 'reports', 'reports.export');
if (denied) return denied;

const full = await requirePremiumLimit(premium, env, 'reports', 'reports', await countReports());
if (full) return full;
```

`premium` is the registry. In the routes of a package, take it from the host: `premiumRegistryOf(host)`.
`requirePremium(premium, env, 'reports')` asks for the license alone.

The answer to a closed gate is `402 PREMIUM_REQUIRED`, with the package, the reason and the address to buy in
`metadata`. It is `403 PREMIUM_UNAVAILABLE` when money would not help: the package is switched off, or not there.

## Show it on a page

```tsx
import { premiumRequest } from '@/lib/premium';
import { PremiumGate, PremiumProvider, usePremiumFeature } from '@ottabase/premium/react';

function ExportButton() {
    const gate = usePremiumFeature('reports', 'reports.export');
    return <button disabled={!gate.allowed}>Export</button>;
}

export const ReportsPage = () => (
    <PremiumProvider request={premiumRequest}>
        <PremiumGate packageKey="reports" title="Scheduled reports" description="Sends a report every Monday.">
            <ExportButton />
        </PremiumGate>
    </PremiumProvider>
);
```

`request` is the app's own API client, so that the question goes out for the same organization as the rest of the page.

A closed gate shows what is closed, why, and a button "View plans" when paying would open it. Pass a `fallback` to show
something else, or `null` to show nothing.

`PremiumUpsell` is that closed gate by itself.

`<PremiumPackagesManager />` is the whole admin page: every package, what its license opens, a field for the key and a
button that checks again. It asks before it removes a license. A key that the environment sets has no field. For a page
of your own that shows its errors itself, use `usePremiumLicense({ meta: { errorPresentation: 'local' } })`, or the app
shows them a second time.

## Run it in an app of your own

```typescript
import { createKvStateStore, createPremiumRegistry, isPremiumPackage } from '@ottabase/premium';
import { createPremiumAdminRouter, mountPremiumPackages } from '@ottabase/premium/server';

export const premium = createPremiumRegistry<CloudflareEnv>({
    packages: packages.packages.filter(isPremiumPackage),
    appId: (env) => env.APP_ID,
    getStore: (env) => (env.OBCF_KV ? createKvStateStore(env.OBCF_KV) : null),
});

mountPremiumPackages(router, premium, { packages });
router.mount('/api/premium', createPremiumAdminRouter(premium, { requireAdmin }));
```

`requireAdmin` returns a response to refuse, or `null`. The package does not know who your administrators are.

## Act when a license changes

`lifecycle` in the manifest takes `onInstall`, `onUpgrade`, `onActivate` and `onDeactivate`. Each gets the `env`, the
versions and the claims of the license.

They run when a request finds that something changed. An error in one is logged and ignored, and one can run twice, so
do nothing in them that must succeed. That belongs in a migration.

Nothing calls `onUninstall` by itself. Call `premium.uninstall(env, 'reports')` before you take the package out. It does
not delete tables.

## Reference

### Entry points

| Import                            | Holds                                                                     |
| --------------------------------- | ------------------------------------------------------------------------- |
| `@ottabase/premium`               | `definePremiumPackage`, the registry, checking a license                  |
| `@ottabase/premium/server`        | `requirePremium`, `requirePremiumFeature`, `requirePremiumLimit`, the API |
| `@ottabase/premium/react`         | `PremiumProvider`, `PremiumGate`, the hooks, the admin page               |
| `@ottabase/premium/license-tools` | `generateLicenseKeypair`, `issueLicense`. For the seller only             |

### Fields of the manifest

Those of [any manifest](../kernel/README.md), and these:

| Field              | Meaning                                                              | Default   |
| ------------------ | -------------------------------------------------------------------- | --------- |
| `licensePublicKey` | Checks the signature. Without it, the package is free                | None      |
| `vendor`           | Who sells it                                                         | None      |
| `purchaseUrl`      | Where to buy it                                                      | None      |
| `graceDays`        | How long it goes on after the license ends. 0 is a hard end          | 14        |
| `features`         | What a license can open                                              | None      |
| `freeFeatures`     | What is open without one                                             | None      |
| `freeLimits`       | Limits without one. A license can change them, and -1 is no limit    | None      |
| `routes.gate`      | `license` closes all routes. `entitlements` leaves the check to each | `license` |

### Claims of a license

`pkg`, `plan` and `licensee` are required. `features` and `limits` say what it opens. `appId` ties it to one app, `exp`
and `nbf` are its end and its start in seconds, and `seats` is only for show. A license looks like
`otta_premium_v1.<claims>.<signature>`, signed with ECDSA P-256.

### Options of `createPremiumRegistry`

| Option       | Meaning                                                       | Default    |
| ------------ | ------------------------------------------------------------- | ---------- |
| `packages`   | The premium packages                                          | Required   |
| `appId`      | The app that a license may be tied to, or a function of `env` | None       |
| `getStore`   | Where to keep keys that somebody pastes                       | In memory  |
| `disabled`   | Keys of packages that are off                                 | None       |
| `cacheTtlMs` | How long an answer is kept                                    | One minute |
| `cacheKey`   | Keeps answers apart when one registry serves several apps     | By `env`   |

### Hooks

| Hook                                             | Gives                                                      |
| ------------------------------------------------ | ---------------------------------------------------------- |
| `usePremiumEnabled(key)`                         | Whether the package works                                  |
| `usePremiumFeature(key, feature)`                | Whether a feature is open                                  |
| `usePremiumLimit(key, limit, current)`           | Whether there is room for one more                         |
| `usePremiumPackages()`, `usePremiumPackage(key)` | The packages, with state, plan, features and limits        |
| `usePremiumLicense()`                            | `activate`, `remove` and `refresh`, for a page of your own |

`explainPremiumReason(reason)` is the reason as a sentence.

## Limits

- A license covers the whole app, not one of its organizations.
- A limit that you never declare is no limit.
- The gate on a page stays closed while it loads and when loading fails. The server decides in any case.
- `PremiumGate` works for everybody `requireViewer` lets through: in otta-web, anyone who is signed in. Only those who
  pass `requireAdmin` also read who holds the license and until when.
