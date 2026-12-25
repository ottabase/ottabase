# Premium packages

How to add a paid package to an Ottabase app, and how to build one and sell it with license keys. Every package in this
repository is free, so you need this only when you buy an add-on or make one.

A premium package is an ordinary package with a license in front of it.
[`@ottabase/premium`](../packages/premium/README.md) does the licensing and lists every function. With no premium
package installed it does nothing.

## Ottabase Pro

Ottabase Pro is the paid bundle from the makers of Ottabase: billing, a support inbox, campaigns, error tracking and
more. It does not use license keys. You get access to a private repository, copy it into yours, and own the code.

[ottabase.com/pro](https://ottabase.com/pro) lists the packages and prices. Pro lives at `packages/pro` as a git
subtree. Once it is there:

```bash
pnpm otta add pro
```

Later releases come in with `pnpm otta pro update`.

## Install a premium package

1. Add the package to the app, then list its manifest in `apps/otta-web/ottabase/packages.ts`, next to the free ones:

```typescript
import { createReportsPackage } from '@acme/reports';
import { resolvePackageCaller } from './packages/caller';

const reportsPackage = createReportsPackage({
    resolveCaller: resolvePackageCaller,
});
```

2. Add its key to `src/ottabase/config/packages.ts`, with its pages if it has any. If it has tables, export them from
   `ottabase/db/schema.ts`. A test fails when the lists do not match.
3. Create its tables:

```bash
curl -X POST http://localhost:3004/api/ottaorm/init
```

4. Paste the license under **Admin**, **Growth**, **Premium packages**.

Its routes, menu entries and scheduled tasks come from the manifest, as with any package.

### Styles

A package inside `packages/` gets its styles without any work. For one installed from npm, add its source to
`apps/otta-web/src/styles/globals.css` with `@source`.

### Remove it

Delete it from both lists. Its pages and routes are gone with the next deploy. Its tables stay, because removing an
import should never delete a customer's data. Drop them with a migration if you mean to.

## Where the license goes

| Place                     | For                                       | Order  |
| ------------------------- | ----------------------------------------- | ------ |
| `PREMIUM_LICENSE_REPORTS` | One package, named in capitals            | First  |
| `PREMIUM_LICENSES`        | Several: `{"reports":"otta_premium_v1…"}` | Second |
| The admin page            | Pasting a key without a deploy            | Last   |

The environment wins on purpose, so that a key you deploy is the one in use. A key that does not work is refused when
you paste it, and the one before it stays.

`PREMIUM_PKG_REPORTS=false` switches a package off, with or without a license.

A license covers the whole app. It is not a plan for one of your customers: for that, use
[`@ottabase/flags`](../packages/flags/README.md).

## What a license can be

| State        | Works  | Meaning                                         |
| ------------ | ------ | ----------------------------------------------- |
| `active`     | Yes    | Everything the license includes                 |
| `grace`      | Yes    | Expired, but still inside the grace period      |
| `expired`    | Partly | The free part works, the paid part is closed    |
| `unlicensed` | Partly | No key. The free part works, if there is one    |
| `invalid`    | Partly | Wrong signature, package or app. As with no key |
| `disabled`   | No     | Switched off                                    |

The check runs in the app, without a call to the vendor. The answer is kept for 60 seconds, so a new key can take a
minute to count everywhere. **Re-check licenses** on the admin page asks again.

## Build one

Start from a normal package: [Make a package](./PACKAGE_CREATION_GUIDE.md). Then use `definePremiumPackage` in its
manifest:

```typescript
import { definePremiumPackage, premiumRegistryOf } from '@ottabase/premium';
import { createReportsRouter } from './routes';
import { reportsTable } from './schema';
import { Report } from './ottaorm-models/Report';

export const reportsPackage = definePremiumPackage({
    key: 'reports',
    name: 'Scheduled reports',
    version: '1.0.0',
    purchaseUrl: 'https://acme.example/pricing',
    licensePublicKey: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE…',
    graceDays: 14,

    features: ['reports.export'],
    freeFeatures: ['reports.view'],
    freeLimits: { reports: 1 },

    tables: { reportsTable },
    models: [Report],
    routes: {
        basePath: '/api/reports',
        gate: 'entitlements',
        build: (host) => createReportsRouter(premiumRegistryOf(host)),
    },
});
```

It takes everything a free manifest takes: policies, migrations, menu entries, scheduled tasks, health checks.
[`@ottabase/kernel`](../packages/kernel/README.md) lists the fields. Without `licensePublicKey` the package is free.

### Choose the gate

- `gate: 'license'`, the default, closes every route of the package until there is a license. You cannot forget one.
- `gate: 'entitlements'` leaves the routes open, and each paid one checks for itself. Use it when there is a free part.

```typescript
import { requirePremiumFeature, requirePremiumLimit } from '@ottabase/premium/server';

const denied = await requirePremiumFeature(registry, env, 'reports', 'reports.export');
if (denied) return denied;

const used = await Report.count();
const full = await requirePremiumLimit(registry, env, 'reports', 'reports', used);
if (full) return full;
```

A refusal is a `402 PREMIUM_REQUIRED` with the address of your price page. Count the usage on the server. A number from
the browser lets the caller choose their own limit. A limit you never declare is unlimited.

A scheduled task has no route in front of it. Keep the registry from `routes.build(host)` in a variable and let the task
ask it too.

### Show it in the interface

```tsx
import { PremiumGate, PremiumProvider } from '@ottabase/premium/react';
import { premiumRequest } from '@/lib/premium';
import type { ReactNode } from 'react';

export function PaidExport({ children }: { children: ReactNode }) {
    return (
        <PremiumProvider basePath="/api/premium" request={premiumRequest}>
            <PremiumGate packageKey="reports" feature="reports.export">
                {children}
            </PremiumGate>
        </PremiumProvider>
    );
}
```

- The gate shows an offer instead of the button. The server still decides.
- Keep the page's address when the license ends, and show the offer there. A page that vanishes looks like a bug.
- The bundle may hold one copy of `@ottabase/premium/react`. With two, every gate stays closed. `vite.config.ts` in the
  template has the alias that prevents it, and `premium-single-instance.test.ts` checks it.

### Make licenses

Once, on your own machine:

```typescript
import { generateLicenseKeypair, issueLicense } from '@ottabase/premium/license-tools';

const { publicKey, privateKey } = await generateLicenseKeypair();

const token = await issueLicense(
    {
        pkg: 'reports',
        plan: 'pro',
        licensee: 'Customer Inc',
        features: ['reports.export'],
        limits: { reports: 50 },
    },
    privateKey,
    { expiresInDays: 365 },
);
```

The public key goes into the manifest. Add `appId` to the claims to tie a license to one app.

> [!WARNING]
>
> Whoever has the private key can make licenses for your package forever. Keep it out of the repository, out of the app
> and out of any environment the app can read.

### Know what a license can do

- **You cannot take it back.** It is valid until it expires. For subscriptions, make short ones and send a new one with
  each payment.
- **It does not stop someone who can read the source.** They can put their own public key in. If the code itself is what
  you sell, sell access to a private repository. That is what Ottabase Pro does.
- **Let the free part live.** When a license ends, people should keep their data and the basic features.
- **Lifecycle hooks may fail and may run twice.** An error in `onInstall` or `onUpgrade` is logged and ignored. Put work
  that must succeed in a migration.

## The API

All of it is under `/api/premium`, and none of it ever returns a key. Who holds a license, where it is kept and until
when is for platform administrators only:

| Request                         | Who                     | What it does                |
| ------------------------------- | ----------------------- | --------------------------- |
| `GET /packages`                 | Anyone signed in        | Every package and its state |
| `GET /packages/:key`            | Anyone signed in        | One package                 |
| `POST /packages/:key/license`   | Platform administrators | Saves a key                 |
| `DELETE /packages/:key/license` | Platform administrators | Removes the saved key       |
| `POST /refresh`                 | Platform administrators | Checks every license again  |
