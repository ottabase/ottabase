# @ottabase/flags

Answers one question: may this customer do this? You describe your plans, with what each contains, and ask before a paid
feature. Reach for it when some things are only for people who pay.

To count something that is used up, such as AI tokens, use [`@ottabase/meter`](../meter/README.md).

## Install

```bash
pnpm otta add flags my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/flags.ts` and the line
in the package list. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to create its table.
otta-web and the `saas` preset already have it.

## Quick example

Describe the plans in the composition:

```typescript
import { createFlags, UNLIMITED } from '@ottabase/flags';

export const flags = createFlags<CloudflareEnv>({
    plans: {
        free: { label: 'Free', limits: { projects: 3 } },
        pro: { label: 'Pro', features: ['export'], limits: { projects: UNLIMITED } },
    },
    defaultPlan: 'free',
    upgradeHref: '/billing',
});
```

Then ask in a route:

```typescript
import { errorResponse } from '@ottabase/utils/http-errors';
import { resolvePackageCaller } from '../../ottabase/packages/caller';
import { flags } from '../../ottabase/packages/flags';

const caller = await resolvePackageCaller(request, env);
if (!caller) return errorResponse('Sign in first', 401);

const denied = await flags.requireFeature(env, caller, 'export');
if (denied) return denied;

const full = await flags.requireLimit(env, caller, 'projects', await countProjects());
if (full) return full;
```

Both give nothing when it is allowed, and a 402 with the plan and a link to `/billing` when it is not. Count on the
server: a number from the browser can be anything.

## Say who is on which plan

Until you do, everybody is on the default plan. `resolvePlan` is where your billing comes in:

```typescript
import { createFlags } from '@ottabase/flags';

export const flags = createFlags<CloudflareEnv>({
    plans: { free: {}, pro: { features: ['export'] } },
    defaultPlan: 'free',
    resolvePlan: async (env, { organizationId }) => findPlan(env, organizationId),
});
```

It may return several, such as one for the person and one for their organization. The one that stands last in `plans`
wins, or the one with the highest `rank`.

## Make an exception for somebody

A platform administrator can change the answer for one person, one organization or everybody:

```bash
curl -X POST https://app.example.com/api/flags/overrides \
  -H "Content-Type: application/json" -H "Cookie: …" \
  -d '{"organizationId":"org_1","key":"feature:export","value":true,"reason":"Trial","expiresAt":1798761600000}'
```

| Key            | Value                 | Does                       |
| -------------- | --------------------- | -------------------------- |
| `plan`         | The name of a plan    | Puts them on that plan     |
| `feature:<id>` | `true` or `false`     | Gives or takes one feature |
| `limit:<id>`   | A number, -1 for none | Sets one ceiling           |

A person's exception wins over their organization's, and that one over the app's. With `expiresAt`, in milliseconds, it
ends by itself.

From code, create a `FlagOverride` and call `flags.invalidate()`.

## Hide what they cannot use

Put the provider around the part of the app that needs it, once:

```tsx
import { FlagsProvider, PlanGate } from '@ottabase/flags/react';
import { useApiClient } from '@ottabase/ottaorm/client';
import { useCallback } from 'react';

export function Exports() {
    const api = useApiClient();
    const load = useCallback(async <T,>(path: string) => (await api<{ data: T }>(path)).data, [api]);
    return (
        <FlagsProvider request={load}>
            <PlanGate feature="export" fallback={<a href="/billing">Upgrade to export</a>}>
                <button>Export</button>
            </PlanGate>
        </FlagsProvider>
    );
}
```

`useFeature('export')`, `useLimit('projects', count)` and `usePlan()` give the same answers to your own code. While they
load, and when loading failed, the answer is no. This only hides. The route must ask as well.

## Reference

### Entry points

| Import                   | Holds                                                                       |
| ------------------------ | --------------------------------------------------------------------------- |
| `@ottabase/flags`        | `createFlags`, `createFlagsPackage`, `UNLIMITED`, `FlagOverride`, the types |
| `@ottabase/flags/react`  | `FlagsProvider`, `PlanGate`, `useFeature`, `useLimit`, `usePlan`            |
| `@ottabase/flags/schema` | The table                                                                   |

### Options of `createFlags`

| Option        | Meaning                                          | Default    |
| ------------- | ------------------------------------------------ | ---------- |
| `plans`       | Each plan: `label`, `features`, `limits`, `rank` | Required   |
| `defaultPlan` | For those without one                            | Required   |
| `resolvePlan` | Which plan somebody has                          | None       |
| `upgradeHref` | Where the 402 sends people                       | None       |
| `cacheTtlMs`  | How long an answer is kept, in milliseconds      | 30 seconds |

`flags` also has `resolve` for everything at once, and `feature` and `limit` for an answer without a response.

### Tables

`flag_overrides`

### Routes

Under `/api/flags`:

| Route                                      | For                     | Does                            |
| ------------------------------------------ | ----------------------- | ------------------------------- |
| `GET /me`                                  | Anybody signed in       | Their plan, features and limits |
| `GET /overrides?organizationId=&userId=`   | Platform administrators | The exceptions, 200 at most     |
| `POST /overrides`, `DELETE /overrides/:id` | Platform administrators | Adds or removes one             |

## Limits

- A limit that a plan does not name has no ceiling. Write 0 to allow none.
- After a change, other parts of Cloudflare may give the old answer for up to 30 seconds.
- It is not for switching a feature on for a share of your visitors.
