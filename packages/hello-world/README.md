# @ottabase/hello-world

A sample package with one React component in it, to look at before you make your own. No app uses it.

For the real steps, see the [guide to creating a package](../../docs/PACKAGE_CREATION_GUIDE.md).

## Install

It is part of the repository. Build it with:

```bash
pnpm --filter @ottabase/hello-world build
```

## Quick example

```tsx
import { HelloBox } from '@ottabase/hello-world';

export const Greeting = () => <HelloBox name="Ada" />;
```

## Reference

### Props of `HelloBox`

| Prop        | Meaning            | Default |
| ----------- | ------------------ | ------- |
| `name`      | Whom to greet      | `World` |
| `className` | Classes of the box | None    |
| `style`     | Styles of the box  | None    |

It takes its colours, corners and font from the app's CSS variables (`--card`, `--primary`, `--radius`), each with a
fallback for an app without the brand engine. That is how every part here should be coloured.

### Files

| File                                                | What it shows                               |
| --------------------------------------------------- | ------------------------------------------- |
| `package.json`                                      | Name, build, and React as a peer dependency |
| `packages/hello-world/src/index.ts`, `HelloBox.tsx` | One entry point and one component           |
| `HelloBox.stories.tsx`                              | A Storybook story                           |

## Limits

- It has no `exports` field, no manifest and no package descriptor, so it does not show how a package adds routes or
  tables. Look at [`@ottabase/vault`](../vault/README.md) for that.
