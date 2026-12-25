# Make a package

Turn a part of your app into a package that other apps can install with one command. Make one when a second app needs
the code, or when a feature has its own tables, routes and pages and you want to be able to take it out again.

For code only one app uses, a folder in that app is enough.

## The files

```text
packages/notes/
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── README.md
└── src/
    ├── index.ts        what others import
    ├── schema.ts       the tables
    ├── manifest.ts     what it adds to an app
    ├── react/          components
    └── __tests__/
```

A package with functions only needs `index.ts` and its tests. [`packages/flags`](../packages/flags/README.md) is a good
one to copy for the rest.

### package.json

```json
{
    "name": "@ottabase/notes",
    "version": "1.0.0",
    "type": "module",
    "exports": {
        ".": { "types": "./src/index.ts", "default": "./src/index.ts" },
        "./schema": {
            "types": "./src/schema.ts",
            "default": "./src/schema.ts"
        },
        "./react": {
            "types": "./src/react/index.tsx",
            "default": "./src/react/index.tsx"
        }
    },
    "scripts": {
        "lint": "eslint src",
        "type-check": "tsc --noEmit",
        "test": "vitest run"
    },
    "dependencies": {
        "@ottabase/kernel": "workspace:*",
        "@ottabase/ottaorm": "workspace:*"
    },
    "peerDependencies": {
        "drizzle-orm": "catalog:"
    },
    "devDependencies": {
        "drizzle-orm": "catalog:",
        "typescript": "catalog:",
        "vitest": "catalog:"
    },
    "ottabase": {
        "key": "notes",
        "factory": "createNotesPackage",
        "tables": {
            "import": "@ottabase/notes/schema",
            "names": ["notesTable"]
        }
    }
}
```

- **Exports point at the source.** The app compiles it, so there is nothing to build. Do not add a `build` script then:
  a second, built copy would have its own memory, and a registry in it would be empty.
- **Three scripts are required.** Turborepo skips a script that is not there, without a word, and CI passes.
- **`workspace:*`** is for packages in this repository, `catalog:` for versions in `pnpm-workspace.yaml`. What the app
  has to share with the package, such as React and Drizzle, goes under `peerDependencies`.
- **`ottabase`** is what `otta add` reads. The [CLI](../packages/cli/README.md) and the
  [kernel](../packages/kernel/README.md) describe its fields.

Build with `tsup` instead when something outside a bundler has to load the package, such as a Node script.
`packages/audit` shows that shape. It then needs a `build` script too.

### tsconfig.json

```json
{
    "extends": "../../tsconfig.json",
    "compilerOptions": {
        "jsx": "react-jsx",
        "skipLibCheck": true,
        "lib": ["esnext", "dom", "dom.iterable"]
    },
    "include": ["src/**/*"],
    "exclude": ["node_modules", "dist"]
}
```

### vitest.config.ts

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: { environment: 'node' },
});
```

Use `jsdom` for a package with components. Do not add an ESLint config: a local one switches the framework's rules off.

## Say what it adds

The manifest lists everything the package brings to an app:

```typescript
// packages/notes/src/manifest.ts
import { definePackage, type PackageExtras } from '@ottabase/kernel';
import { RLSPolicies } from '@ottabase/ottaorm';
import { Note } from './Note';
import { notesTable } from './schema';

export function createNotesPackage<Env>(extras: PackageExtras<Env> = {}) {
    return definePackage<Env>({
        key: 'notes',
        name: 'Notes',
        version: '1.0.0',
        tables: { notesTable },
        models: [Note],
        policies: [{ model: 'notes', policy: RLSPolicies.TenantScoped() }],
        ...extras,
    });
}
```

- A table's name in `tables` has to end in `Table`, or it is never created.
- A model without a policy is refused to everyone.
- What needs the app, such as its session, comes in through the options. A package never imports an app.

[`@ottabase/kernel`](../packages/kernel/README.md) lists the rest: routes, scheduled tasks, jobs, events, menu entries,
settings and health checks.

## Keep the main entry free of components

`@ottabase/notes` is for models, types and functions. Components go into `@ottabase/notes/react`. The Worker loads the
first one, and must not get React with it. Lint checks this. Add a small test too:

```typescript
import { expect, it } from 'vitest';
import * as entry from '../index';

it('has no components in its main entry', () => {
    expect(Object.keys(entry)).not.toContain('NoteList');
});
```

## Install it

```bash
pnpm install
pnpm otta add notes otta-web --dry-run
pnpm otta add notes otta-web
curl -X POST http://localhost:3004/api/ottaorm/init
```

The last line creates the tables.

### By hand

`otta add` writes these. If you do it yourself, all of them are needed:

1. `package.json` of the app: `"@ottabase/notes": "workspace:*"`.
2. `ottabase/packages/notes.ts`: the package with your app's options.

```typescript
import { createNotesPackage } from '@ottabase/notes';

export const notesPackage = createNotesPackage<CloudflareEnv>();
```

3. `ottabase/packages.ts`: import it, and add it to the list.
4. `ottabase/db/schema.ts`: `export { notesTable } from '@ottabase/notes/schema';`.
5. `src/ottabase/config/packages.ts`: `definePackageClient({ key: 'notes' })`, with its pages if it has any.

The test in `ottabase/__tests__/packages-registration.test.ts` names what is missing:

```bash
pnpm --filter @ottabase/otta-web test packages-registration.test.ts
```

To reach the model through `/api/ottaorm`, also
[add it to the list](./RBAC_MULTI_TENANT_GUIDE.md#what-the-crud-route-serves) of models that route serves.

### Styles

Tailwind only writes the classes it finds. `apps/otta-web` looks in every package, so there is nothing to do. An app
that names its packages one by one needs a line for yours. Without it, the classes have no effect and nothing warns you:

```css
@source '../../../packages/notes/src';
```

The path starts at the folder of the CSS file.

## Before you share it

- [ ] `pnpm turbo run lint type-check test --filter=@ottabase/notes` passes
- [ ] Two organizations cannot see each other's rows: [Testing](./TESTING.md#test-a-route) shows how to check
- [ ] The README says what it does, how to install it and what it does not do
- [ ] It works in an app made with `otta new`, not only in `otta-web`

To sell it, see [Premium packages](./PREMIUM_PACKAGES.md).
