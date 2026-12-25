# Build your app on Ottabase

How to keep your own app and still take each new version of Ottabase. Read it before you change anything under
`packages/`, and again before your first update.

Ottabase is a repository you copy, not a package you install. Your app lives in `apps/<your-app>`, the framework in
`packages/`. Updates stay cheap if you change the framework's code rarely and write down each change where the next
update will find it.

These rules are for your copy. Ottabase's own repository follows its maintainers' process.

## Who owns what

| Path                                           | Owner    | What an update does                                               |
| ---------------------------------------------- | -------- | ----------------------------------------------------------------- |
| `apps/<your-app>/`                             | You      | Keeps yours and merges in what changed in the template            |
| `packages/`, root tooling, `.claude/skills/`   | Ottabase | Takes the new version, with your recorded changes on top          |
| `OTTABASE_LOCAL.md`, `.ottabase-upstream.json` | You      | Nothing: your record of what differs and which version you are on |
| `README.md`, `CHANGELOG.md`, `docs/`           | Both     | Keeps both sides, unless you marked the file as yours             |

## Change how Ottabase behaves

Take the first step that works:

1. **Settings.** `ottabase/ottabase.config.ts` and environment variables. Many product decisions are settings already:
   `features.authBehavior.signupRole: 'member'` keeps people who sign up out of the admin, for example.
2. **Your own files.** Anything under `apps/<your-app>`. That includes the `ottabase/packages/<key>.ts` files that
   `otta add` copied in, which hold your settings for each package.
3. **Extension points.** The brand override registry restyles or replaces a built-in component. Auth has hooks such as
   `onSignIn`. Package manifests add routes, models and policies. The event bus tells you what happened.
4. **The package itself.** Prefer a new option whose default keeps today's behaviour, set from your config. You can then
   offer it to Ottabase, and once it ships there your change is step 1. Changing behaviour in place is the last resort.

An update never touches steps 1 to 3, so they need no record. Step 4 does.

## Record a change to Ottabase's code

Do two things in the same commit as the change.

First, add a row to `OTTABASE_LOCAL.md` in the root of the repository. Create the file when you first need it:

```markdown
# Local changes to Ottabase

| id            | kind  | paths                                   | why                       |
| ------------- | ----- | --------------------------------------- | ------------------------- |
| `email-white` | patch | `packages/email/src/templates.ts`       | Our mail layout is white  |
| `toast-z`     | patch | `packages/ui/components/ui/toaster.tsx` | Toasts above our sheets   |
| `our-repo`    | owned | `README.md`, `.github/workflows/`       | Our own README and checks |
```

Then leave a comment with the same id at each place in the code:

```typescript
// ottabase-local: email-white
const background = '#ffffff';
```

There are two kinds of row:

- **`patch`** is code you changed inside one of Ottabase's files. It needs the comment. An update merges it with what
  changed there, and re-applies it by hand if the two collide.
- **`owned`** is a whole file, folder or glob you took over: kept as your own, or deleted. It needs no comment. An
  update leaves it alone and lists what it did not apply, for you to read.

The id is lower case letters, digits and dashes, in backticks. Paths go in backticks too, because a script reads them.

### Check that nothing was lost

```bash
node .claude/skills/ottabase-update/scripts/check.mjs
```

It fails when a `patch` row has no comment left in the code (**Lost**: an update dropped your change) or a comment has
no row (**Unrecorded**). The update runs it before and after. Add it to your CI to check between updates as well; a
repository with no record passes.

The script reads code, not markdown. A file that cannot hold a comment, such as JSON, is either `owned` or carries the
comment in a test.

If you would miss a behaviour, write a test for it. That is the stronger guard, and the update runs your tests.

### What needs no row

Everything in `apps/<your-app>`, and ordinary edits to shared root files such as `package.json` or a workflow. The
update is a three-way merge, so those survive, and its last step lists every line of yours that did not. A row is for
what you cannot afford to have missed.

## Update to the latest version

Ask your agent to "update Ottabase", or follow the [`ottabase-update` skill](../.claude/skills/ottabase-update/SKILL.md)
yourself. This is what happens:

1. Ottabase is cloned in full into `.upstream/ottabase`, which Git ignores.
2. `.ottabase-upstream.json` says which commit your copy is on (the base) and which apps you renamed.
3. What changed from the base to the new version is applied to your repository file by file, as a three-way merge.
   Changes to a renamed app land in your app. `owned` paths are left alone.
4. Conflicts are resolved by who owns the path. Then the type check, the linter and the tests run, `check.mjs` confirms
   your recorded changes, and the regression map lists every line you had added that is now gone.
5. The base moves forward and everything is committed on a branch, `update/ottabase-<date>`, for you to review.

Nothing is pushed or deployed. The new tables arrive when you run the migrations in each environment.

The record looks like this:

```json
{
    "public": {
        "url": "https://github.com/ottabase/ottabase.git",
        "commit": "<sha>",
        "committedAt": "2026-11-11T22:14:52+00:00",
        "syncedAt": "2026-11-12"
    },
    "apps": { "otta-web": "my-app" }
}
```

> [!WARNING]
>
> Never `git merge` Ottabase into your repository, and never compare the two and make yours match. Both lose the
> difference between your change and ours, and yours is the one that gets reverted.

### Why a clone inside the repository

- It works the same whether you forked or copied the files, and for Ottabase Pro in `.upstream/pro`.
- Ottabase's history never enters yours, so there is no remote branch to merge by accident.
- It is a full checkout. When a test fails after an update, run it in the clone to see whether the failure is ours.
- You can delete it at any time. If you keep it, the next update is a fetch.

Keep the dot in `.upstream/`. Most tools skip folders that start with one, and `.gitignore` and `.prettierignore`
already name it.

## Give a change back

The best local change is one you no longer need. If another app would want yours as an option, open an issue or a pull
request on [ottabase/ottabase](https://github.com/ottabase/ottabase). A row with a clear reason is most of the text.
When it ships, delete the row and its comments and set the option in your config.

If you maintain a framework repository and the apps built on it, the
[`ottabase-downstream` skill](../.claude/skills/ottabase-downstream/SKILL.md) does the same from the framework's side.
