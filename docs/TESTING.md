# Testing

How to run the tests of an Ottabase repository, and how to write one for a model, a route or a component. Everything
runs on [Vitest](https://vitest.dev/), without a browser and without Cloudflare.

## Run tests

Test what you changed, not the whole repository:

```bash
pnpm test --filter=@ottabase/utils
```

One file, or one test by its name:

```bash
pnpm --filter @ottabase/utils test string.test.ts
pnpm --filter @ottabase/utils test -t "isEmail"
```

While you work, let it run again on every save:

```bash
pnpm --filter @ottabase/utils exec vitest
```

`pnpm test` runs everything. `pnpm test:packages`, `pnpm test:apps` and `pnpm test:otta-web` run a part of it.

### Build before you test a second package

`pnpm test --filter=…` builds the packages a target depends on, then tests it. `pnpm --filter … test` does not. So after
a change in a shared package, build it before you test something that uses it, or you test the old version:

```bash
pnpm turbo run build --filter=@ottabase/utils
```

This is the most common reason for a test that fails, or passes, for no reason.

## Where tests live

In `src/__tests__`, next to the code, as `something.test.ts` or `.test.tsx`. In `apps/otta-web`, also under `worker` and
`ottabase`. A test file with another name does not run.

Each package has its own `vitest.config.ts` and a `test` script. Without the script, Turborepo skips the package and
says nothing.

## Test a function

```typescript
import { expect, it } from 'vitest';
import { isEmail } from '../string';

it('accepts an address', () => {
    expect(isEmail('ada@example.com')).toBe(true);
    expect(isEmail('ada')).toBe(false);
});
```

Say in the name what should happen, so that a failure explains itself.

## Test a route

Send a request to the Worker and look at the answer. The database is real SQL, in memory, so policies, casts and unique
columns count. This one checks the rule that matters most: nobody reads another organization.

```typescript
// apps/otta-web/worker/routes/__tests__/tenants.test.ts
// @vitest-environment node
import { createSessionCookieForUser } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { Organization, OrganizationMember, User } from '@ottabase/ottaorm/models';
import { beforeAll, expect, it } from 'vitest';
import worker from '../../../cloudflare-worker';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://app.test';
let env: CloudflareEnv;
const cookies: Record<string, string> = {};

async function get(as: string, path: string) {
    const request = new Request(ORIGIN + path, {
        headers: { cookie: cookies[as] ?? '' },
    });
    const ctx = { waitUntil() {}, passThroughOnException() {} };
    return worker.fetch!(request as never, env, ctx as never);
}

/** A person with an organization of their own, signed in. */
async function person(id: string) {
    const email = `${id}@app.test`;
    await User.create({ id, email, name: id });
    await Organization.create({
        id: `org-${id}`,
        name: id,
        slug: id,
        ownerId: id,
    });
    await OrganizationMember.create({
        userId: id,
        organizationId: `org-${id}`,
        role: 'owner',
        status: 'active',
        joinedAt: 1,
    });
    const { cookie } = await createSessionCookieForUser(
        { id, email, name: id, authAt: Date.now() },
        env as never,
        new Request(ORIGIN),
        getAuthOptions(env),
    );
    cookies[id] = cookie.split(';')[0];
}

beforeAll(async () => {
    const d1 = sqliteD1();
    const kv = memoryKv();
    env = {
        OBCF_D1: d1,
        OBCF_KV: Object.assign(kv, {
            // Sessions read their snapshot this way
            getWithMetadata: async (name: string) => ({
                value: await kv.get(name),
                metadata: null,
            }),
        }),
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'a-test-secret-of-32-characters-or-more',
    } as unknown as CloudflareEnv;
    await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
    });
    // The first request connects the models
    await get('nobody', '/api/health');
    await person('ada');
    await person('bob');
});

it('shows people their own organization only', async () => {
    const own = await get('ada', '/api/ottaorm/organizations/org-ada');
    const other = await get('ada', '/api/ottaorm/organizations/org-bob');

    expect(own.status).toBe(200);
    expect(other.status).toBe(404);
});
```

What each part is for:

- `// @vitest-environment node` is needed, because the database comes from Node.
- `sqliteD1` and `memoryKv` are in `apps/otta-web/ottabase/__tests__/sqlite-d1.ts`.
- `autoInit` creates the tables of every package in the app, as `/api/ottaorm/init` does.
- `createSessionCookieForUser` signs a person in without a password.

To test a permission, create a role and grant it with `user.assignRole(roleId, undefined, organizationId)` before you
sign the person in.

For each new feature, write at least three: it works, a stranger gets a 401, and another organization gets a 404.

## Test a component

```tsx
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Button } from '@ottabase/ui';

it('says what it does', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
});
```

Find things the way people do, by role and by name. This also tells you when a screen reader could not.

## The mocks in the web app

Every test in `apps/otta-web` starts with `vitest.setup.ts`. It puts empty stand-ins for Cloudflare on the global
object, and replaces `fetch`:

| Name                | What it answers                                    |
| ------------------- | -------------------------------------------------- |
| `OBCF_D1`           | `prepare`, `batch`, `exec`: no rows, and no errors |
| `OBCF_KV`           | `get`, `put`, `delete`, `list`: nothing            |
| `OBCF_R2`           | `get`, `put`, `delete`, `list`: nothing            |
| `OBCF_QUEUE`        | `send`, `sendBatch`: nothing                       |
| `OBCF_RATE_LIMITER` | `limit`: always allowed                            |
| `OBCF_REALTIME`     | `get`: nothing                                     |
| `OBCF_ASSETS`       | `fetch`: nothing                                   |
| `fetch`             | Nothing. No test can reach the network by accident |

They keep a component from failing because Cloudflare is missing. They cannot tell you whether a query is right: use
`sqliteD1` for that.

Give one an answer in a single test:

```typescript
import { vi } from 'vitest';

vi.mocked(globalThis.fetch).mockResolvedValueOnce(Response.json({ ok: true }));
```

For AI, `createMockTransport` from `@ottabase/ottaai/testing` answers what you tell it to.

## Coverage

```bash
pnpm --filter @ottabase/utils exec vitest run --coverage
```

It is a report. CI does not measure it. Some packages set a floor in their `vitest.config.ts`, and then this command
fails below it. Set one only where the package already meets it.

`@vitest/coverage-v8` has to be the same version as `vitest`, so update both together.

## In CI

`.github/workflows/ci.yml` runs `pnpm run ci:check` on every pull request to `main` or `develop` and every push to
`main`: lint, types, tests and build. It also makes an app from the smallest preset and checks that one.

## When a test misbehaves

- **It passes alone and fails with others.** Tests in one file share what `beforeAll` made. Give each test rows of its
  own.
- **It passes although the code is wrong.** Look for a missing `await` in front of `expect(…).rejects`.
- **It depends on the time.** Use `vi.useFakeTimers()`, and name the zone: [Time zones](./TIMEZONE_GUIDE.md#test-it).
- **A module is not found.** The package was not built. See
  [Build before you test a second package](#build-before-you-test-a-second-package).
- **`crypto`, `Request` or SQL behaves oddly.** The file runs as a browser. Add `// @vitest-environment node` at the
  top.
