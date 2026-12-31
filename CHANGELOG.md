# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added (Unreleased)

- **A platform admin can clear a person's two-factor sign-in.** "Clear two-factor" on the person's page under Admin,
  Users takes their authenticator app, passkeys and recovery codes off and signs them out everywhere, for a lost device
  or for a factor on the account that is not theirs. Until now only code could do it (`resetTwoFactor`), so a person
  whose only factor was someone else's stayed locked out. `POST /api/admin/users/:userId/two-factor/reset` asks for a
  platform admin who signed in within the last 15 minutes and the CSRF token, is not for the admin's own account, mails
  the person and leaves a row in the audit trail. The page also says whether two-factor is on.
- **otta-web has a new look, built on one idea: a single line.** "Otta" means one and the mark is one stroke, so one
  marker slides between the items of a list (header, sidebars, tabs, settings), icons redraw their stroke when touched,
  and the mark draws itself while a page loads. The verdant preset keeps its hue with more colour in it, cooler
  neutrals, Sora headings, 12px cards and a real elevation scale, in `verdant.json`, the engine defaults, `ui.css`, the
  bootstrap pages and the operator page alike. All-caps micro-labels are gone across the app and the package screens.
  See `docs/DESIGN_SYSTEM.md`.
    - **The command palette finds things.** It used to answer with six placeholder entries that did nothing. It now
      searches the app's pages, the person's own pages, every admin page they may open, the demos and a few actions
      (Ctrl K, ⌘K or `/`, and a search button in the header). `@ottabase/spotlight` gained `useSpotlightResults`,
      groups, suggestions and ranking; shortcuts with `mod` also work while typing in a plain field. In rich text they
      stay with the editor, where Cmd+K makes a link.
    - **One navigation per page.** Public links moved from the sidebar to a full-width header. Admin, the demos, the
      account pages and the studio each bring one rail (`components/SectionShell`), show a trail in the header in place
      of "Back to" links, and keep their frame mounted while pages change. The `app-shell` preset is now
      `navigation: 'topbar'` with a footer, the default route mapping is `/**` alone, and `containerPadding: 'none'`
      means no padding above and below either. Layouts saved in a database are not changed; the built-in presets always
      come from code.
    - **The admin overview starts with the answer**: how many things need a person and what they are, then the size of
      things, the last few audit entries in words, and a directory of every page.
        - **On an upright tablet the side navigation folds into a bar**, as on a phone. It used to take a third of the
          width while the page beside it still laid itself out for all of it.
    - **The home page follows one invoice through an app.** The sample is a small invoicing product with two rival
      studios as its customers. A ball sits on the line: pull it, or press a moment, and it rolls round every loop to
      the sign-in, the invoice, its mail, the studio's earnings and the record, each drawn with the real components in
      the paint you picked. Two buttons step through it and a swipe does on a phone.
    - **The home page below the hero is new**: a model class wired to the small app it makes, every package in the repo
      with one line through whatever it builds on (read from the `package.json` files by `vite.package-index.ts`), and
      the four commands that start it. It no longer renders Editor.js blocks.
    - **A way back to the top** (`components/BackToTop`) comes up on long pages. Its ring fills as the page is read, it
      keeps its corner to the very end, and on a phone it waits until somebody turns back.
    - **The demo index runs five packages on the page** and lists the rest by name. The first is a chart of 5,000 rows
      that says how many milliseconds it took, and takes up to 100,000. Demo pages share a `Stage`: the thing itself,
      its controls, and code written from their state.
    - **The sign-in pages share one frame** (`components/auth/AuthFrame`), and `LoginForm` takes `plain` to render
      without its own card. "Check your email" shows an envelope, or a drawing of your own (`sentPicture`, and `picture`
      on `EmailSent`).
    - **The home page's hero is the mark itself**, drawn in SVG: pluck the line, read what each package on it does,
      repaint the page. It replaces the Three.js scene, so `three` is no longer used by the app.
    - **A page that crashes says so inside its own frame.** The router had no error page, so a crash showed its raw
      fallback; it now shows "This page broke" with a way to try again (`components/BrokenPage`), and an unknown address
      keeps the area it is in. Pages about one record put its name at the end of the trail (`hooks/usePageName`).
    - **The organization switcher can be searched** and lists up to 100 organizations; it stopped at 15.
    - **Docs have a front page.** `/docs` opens on a landing page with every guide and package in named groups
      (`pages/docs/docs-outline.ts`), the README and quickstart are readable there, relative links between documents
      work, and Markdown is drawn as React elements without passing through an HTML string.
    - **The blog, What's new and the policies are set for reading.** Every content block of `@ottabase/ottarenderer` is
      redrawn, the five archives share one frame, and legal clauses are numbered and print cleanly. What's new opens
      with the newest release across the page and lists the ones before it by month, all of them (it stopped at 12).
    - **One conversation component** (`components/comments`) draws comments everywhere: replies in place, reactions,
      guests, and moderation where the comment is. `@ottabase/comments/types` carries the package's rules without the
      ORM.
    - **Account pages save as you go.** Name, picture and region save themselves, security opens with a verdict,
      `/forgot-password` is a page, and revoking, disconnecting and deleting ask first.
    - **The admin's own tools**: a permission check in a sentence, row-level security you can try as someone else, the
      audit log as days of sentences with CSV export, kill switches with what still works in each state, a database grid
      at full width, and migrations that lead with the result.
    - **Writing looks like the page it becomes.** The post editor's canvas has the size and type of the published
      article, thoughts and photo journals have editors of their own, and tags, categories and series can be reordered
      by drag or keys. The media library is a wall of pictures at their own shape, and one picker serves every field
      that takes a file.
    - **Everything outside the app follows**: setup draws the mark one confirmed step at a time, the operator, lockdown
      and short-link pages share its look, the three landing themes are new, every mail is one table layout with a real
      button and a dark version, and social images carry a large title.
    - **Charts are redrawn**: names at the end of their lines, gaps shown as gaps, every chart readable by keyboard and
      as a table, and chart colours that colour-blind readers can tell apart. The analytics page opens with its answer,
      and shortlinks, referrals, AI keys and premium packages are new pages.
    - **Brand kits, layouts and menus are studios** with a live preview: a kit painted while you change it, an address
      tester that says which layout rule wins, menus sorted by drag or keys.
    - **Tables, forms, selects and date pickers are redrawn**, and edit forms name what changed in a save bar. Create
      forms no longer ask for fields nobody may set.
    - **The header holds at every width**: links that do not fit fold into "More", and the search, organization and
      account shrink to icons in that order. Signed in, they used to overlap between 768 and 1100 px.
    - In `@ottabase/ui`: `SearchField`, `Pager`, `SaveBar`, `TickLine`, `SkeletonRows`, `useGlide` and `GlideMarker`,
      `PageSection`, `StatGroup`, `RollingNumber`, `Card interactive`, `TableRow interactive`, `Kbd live`, checks that
      draw themselves, a one-line spinner, and a theme switch that opens the new theme from the button where the browser
      can.
    - **Code blocks are always dark** (`@ottabase/ui-code-highlight`), with one syntax palette made for that ground. A
      theme's own `--syntax-*` still wins.
    - **Data tables, generated forms and the uploader follow the theme.** Tables sit on a card with the selection in the
      accent, form fields match the kit's inputs, and `@ottabase/ottaupload` uses the design tokens instead of fixed
      blues and greys, so it now works in dark mode.
- **The audit log fills itself.** It used to hold brand, CrudHub, file, MCP and OAuth rows only. It now records
  sign-ups, sign-ins (refused ones too), sign-outs, password changes, sessions ended, organizations, members,
  invitations, roles, API keys, webhooks, alert channels, plan overrides, licences, backups, restores and scheduled
  tasks. One table names the requests (`apps/otta-web/worker/lib/audit-trail.ts`), so a package needs no audit code of
  its own. Rows keep a few safe fields and the names of the rest, never a body. Things no organization owns go on the
  platform's trail.
- **The queues page lists the jobs the app can run**, with what each is for. It showed five names written into the
  route; it now reads `packages.jobs()`, so events, scheduled tasks and jobs of installed packages are there too. A
  package says it beside the handler: `queue: { 'shop:send-receipt': { description, handler } }`. A handler alone still
  works. An older `@ottabase/kernel` cannot run a job that is described like this.
- **An unsubscribe link asks first.** Opening it unsubscribed at once, so a mail filter did too. It now shows a page
  with a button; one-click unsubscribe in mail apps works as before. Whoever left by a link can take it back on the same
  page (`onResubscribe`, event `email.resubscribed`); an address that bounced, complained or was taken off by somebody
  else stays off.
- **Privacy: a referrer no longer sees who signed up.** `GET /api/referrals/tracking` and `GET /api/referrals/user`
  answered with the other person's IP address, browser, country and account id. The first now holds the name in the
  link, the state and the two dates, the second only totals.
- **Layouts**: `sidebarCollapsible` and `sidebarPosition` are gone from `LayoutConfig` (nothing read them), and the
  small header follows `headerSticky` like the large one.
- **Scheduled posts publish themselves.** `createOttablogPackage` brings the task `ottablog:publish-scheduled` (every
  minute); nothing ran it before. An app that is already set up needs `POST /api/ottaorm/init` once.
- **A brand kit now reaches the app**: its name, tagline, logos and icon in the header, footer, sign-in pages, browser
  tab, link previews and mails, "visitors can switch" and "hide the Ottabase line". They were saved and never read.
  `applyBrandToEmail` is replaced by `brandForEmail`. A kit without tokens gets the theme's 12px corners, not 8px.
- **Seven theme presets are new** (`default`, `neo`, `crisp`, `funky`, `artisan`, `midnight`, `rose`), with every colour
  the kit asks for and type, corners, shadows and motion of their own. Several could not be read under the new design:
  Rose drew white links on white. A test now measures every preset in light and dark. `visited` and `marquee` no longer
  hide the text of the selected sidebar item.
- **The access page answers from granted roles.** It read the place on the team, which grants nothing, and could say yes
  where the API answers 403.
- **An audit row names the person** also when it was written with the account id alone, as an API key does, and can be
  found by their address.
- **Analytics numbers are right.** Averages and sums count what Cloudflare's sampling left out, percentiles use the
  function its SQL has (`quantileExactWeighted`), and demo, staging and preview read their own events instead of
  production's. Event names may hold a dot.
- **`POST /api/analytics/track` is limited** to 120 events a minute for one address, and says itself which app an event
  belongs to (`handleAnalyticsTrack({ appId })`, was `defaultAppId`).
- **`PremiumGate` opens for members.** Only administrators could read `/api/premium`, so a paid feature stayed closed
  for everybody else. Who holds a license and until when is for platform administrators only.
- **A package can bring its own way in and its own words for the audit log.** `signIn` on a public route puts a button
  on the sign-in page and hands over where the person was going, and `audit` holds two sentences for each action the
  package writes (`@ottabase/kernel/client`). `otta add` wires both from `package.json`. `LoginForm` takes `otherWays`.
- **A PDF is printed on the paper its page names**: `pageSize: 'a4'` was laid out for A4 and printed on Letter.
- **A long title gets a share picture.** `ogImageUrl` cuts words over `CARD_LIMITS`; it signed them as they were, and
  the route refused the card. `@ottabase/og` exports `contrast`, `ems` and `visibleOn`.
- **`@ottabase/spotlight`** calls `onOpenChange` once for every opening and closing (never for a key, twice for Escape
  before), and `createApiSearchHandler` stops a search that newer typing replaced.
- **`@ottabase/ui-mantine` stays on its page.** One visit to a page with Mantine restyled the whole app until a reload.
  It wears the app's brand by default (`app`), `themeOverride` merges, and `storagePrefix`, `MANTINE_DEMO_COLOR_DEFAULT`
  and `MANTINE_DEMO_THEME_COLORS` are gone.
- **Migrations show the difference first.** Opening the page used to change the database. It now asks what would change
  (`POST /api/ottaorm/init` with `{ "dryRun": true }`), lists it table by table, and a button names the change it makes.
  Two people pressing at once are safe: a run holds a lease in `_ottabase_migration_lease`, and the second one waits,
  then finds nothing to do or gets 409 `MIGRATION_RUNNING`. The audit log records a run only when it changed something.
  The difference names renamed columns too, and a rename that cannot be right. `@ottabase/ottaorm` exports `planInit`
  and `withMigrationLease`, results also carry `indexesCreated`, `tablesRebuilt`, `columnsDropped`, `columnsBlocked` and
  `failures`, and a failed read of the tables is an error instead of "no tables".
- **CrudHub starts with what changed.** Its index lists the last changed record of every model and searches the records
  of all of them (`GET /api/admin/crudhub/_recent` and `/_search?q=`, with the permissions of each model).
  `CrudHubDirectory` takes `initialQuery` and `onQueryChange`.
- **Three admin pages got a line of their own.** The audit log draws each day from midnight to midnight, folds repeats
  and names a person once. Scheduled tasks show the next 24 hours. A user's page answers "Can they do this there?" step
  by step from the person to the place to the role.
- **One search for everything.** The palette (Ctrl K, or Search in the header) finds pages, guides, the manuals of all
  packages, demos and blog posts, in groups. The list of docs loads when it opens. For your own app,
  `@ottabase/spotlight` gained `useSpotlightSource`, `alsoSearch` for a second source such as an endpoint, and
  `fallback` on an entry. `emptyMessage` may be a function and `renderEmpty` gets the query.
- **One way to read.** The docs, the policies, the blog and What's new take their text, links, code and lists from the
  `--reading-*` tokens in `components/reading.css`, and the editor shows the same while you write. Standard text is
  17px, articles stay at 18px.
- **`@ottabase/docs`**: `notFound` on `DocsLayout`. It no longer renders a `<main>`, because the app around it has one.
- **`@ottabase/legal`**: a value that is still a placeholder counts as missing. Its clause is left out, and one line
  under the title says that the document is a draft and what is not set. `missingFromLegalConfig()` gives the list.
- **The five demos that need an account show themselves signed out**, on a sample, and only their main button asks for
  one. The nine Cloudflare demos are in the menu and page into each other.
- **`ChoiceTiles`** takes `manual`: the arrow keys move, a click or Space chooses. For a theme that goes live at once.
- **One height for buttons, fields, selects and segmented controls**: `--control` (36px, 44px on a phone) and
  `--control-sm` (32px and 36px). Set them in your theme and everything that stands in a row follows.
- **`NumberInput`** takes `fixedDecimals`, so a price reads 2.40 and not 2.4.
- **`SheetSteps`** walks from one record to the next inside a `Sheet`, by button or with J and K. **`usePageBleed`**
  lets a tool run to the edges of the page. **`SearchField`** takes `maxLength`.
- **`@ottabase/ui`: new pieces**: `Verdict` (the answer a status page is opened for), `SetupSteps` (a feature that is
  not set up yet), `LoadFailed` (one way to say that something did not load), `ChoiceTiles` (choose a look by its
  picture) and `IconTips` (names every icon button, by pointer and keyboard; `UIProviders` mounts it). A sheet scrolls
  by itself and keeps its buttons at the foot. `ConfirmDialog` puts the way back first in every tone and asks about
  unsaved changes in its own words.
- **`@ottabase/ui`**: menus of every kind look and behave the same and stay on a phone's screen, tooltips and hover
  cards are no longer cut off by the box they are in, `CommandDialog` has a `title`, and only a `destructive` `Alert`
  interrupts a screen reader (`role="status"` otherwise).
- **A button that is `loading` keeps the keyboard focus** and takes no second press. It is `aria-disabled` and no longer
  `disabled`, so a test that looks for `disabled` has to change.
- **Shortening the session length ends older sessions.** They would otherwise outlive the record that they were signed
  out, and work again.
- **A page that is closed to somebody says who it is for** and which account is asking (`components/NoAccessPage`), in
  place of "Missing privilege: admin".
- **A long name no longer refuses the account.** Somebody whose name made the workspace's address longer than 50
  characters could not sign up.
- **Mails and posts carry the brand's name everywhere**: a sign-in link said "Sign in to Ottabase" in every app. A new
  brand kit starts without a name of its own, so the one in `ottabase.config.ts` shows until you give the kit one
  (`ensureAppBrandDefaults(appId)`; the brand engine takes the app's name as `APP_NAME`).
- **An analytics filter that cannot be used is refused** (400 `INVALID_FILTER`) instead of answering with everything,
  and a 90-day chart includes today.
- **Forms and tables**: a file field uploads (it sent no `purpose` and could not read the answer;
  `formConfig.uploadPurpose` sets it), a chosen `File` passes validation, the rules `alpha_dash` and `in:a,b` are
  enforced (both were ignored). `useServerTable` reads the API's `pagination.total`, so it gets past page one; it takes
  a `fetcher`. `searchFields`, `pageSizeOptions` and `useDeleteComment` are gone (read by nothing, or able to fail
  only).
- **Small fixes to forms and lists**: a required text left empty says so in the words of its model, a table steps back
  when the rows of its last page are gone, and `ModelCrud` shows a search only for a model with a searchable field.
- **The editor offers only blocks that are loaded.** `image` loads by default. The link preview block does not: it needs
  a route that fetches any address, which a Worker cannot do safely. Markdown export covers columns, references and
  links, and `@ottabase/ottaeditor/styles.css` is exported.
- **`@ottabase/ottaorm`**: `collectTableSchemas` finds real tables, relations leave out soft-deleted rows.
- **`@ottabase/utils`**: time zones under today's names (`Asia/Kolkata`), old ones still understood; `generateUUID()`
  gives a UUID; currencies use their own decimals.
- **`@ottabase/queue`**: chained jobs run (`chainQueue` and `chainPriorityQueues` are functions of `env`), and a batch
  no longer drops jobs whose priority has no queue of its own.
- **`@ottabase/notifications`**: `dispatchNotification` tries every channel and then throws a
  `NotificationDispatchError` with the ones the queue refused. One job per channel, so a retry sends only on the channel
  that failed. Mails no longer print raw metadata.
- **`@ottabase/cf-realtime`**: a message sent with `persistForOffline` arrives once. It has an id now, so the page
  confirms it and the room drops its copy, and whoever sent a message is not sent it back.
- **`@ottabase/audit`**: a failed audit row is logged and no longer fails the request. `includeResponseBody` is gone.
- **`@ottabase/meter`**: `GET /me` includes the organization's credits, marked `organizationWide`.
- **`@ottabase/i18n`**: `interface AppWords` types an app's own words.
- **`authBehavior.sessionMaxAge` works.** Only `AUTH_SESSION_MAX_AGE` did, which still wins.
- **Removed, because nothing could call them**: `RBACCache.invalidateUser`, `LifecycleHooks.onUninstall` for free
  packages.
- **The browser logger sends nothing** unless `VITE_LOG_ENDPOINT` is set. It posted to `/api/logs`, which does not
  exist.
- **Links to the next and previous page keep the search, filter and order**, and a page size over the limit gives the
  limit instead of the default.
- **Referrals**: clicks carry their campaign, a link to a name nobody has no longer blocks later ones, `/r/` works in
  development, and the public click route is rate limited.
- **`toUTC` leaves text that names its own zone alone** (`2026-01-15T14:30:00Z`).
- **Lists in the studio read every row.** Tags, categories, series, versions and changelog entries stopped at the first
  15, so saving a post could drop tags it did not show. Publish times no longer drift by the time zone on each save, and
  a failed save says "Not saved".
- **`useFileUpload` keeps its limit when the list is full**, and removing a file stops its upload.
- **Mails keep their links in plain text.** The text part dropped every address, so verify and reset mails had none.
  `renderEmail` takes a `preheader`, and sign-in mails say how many minutes the link works.
- **Dark embeds are dark.** `@ottabase/ottarenderer`'s fallback tokens sat outside a layer and beat the theme's.
- **Post kinds and states have one set of words** (`CONTENT_TYPES`, `POST_STATUSES`): Article, Thought, Photo journal,
  Guide. `@ottabase/ui`'s status language gains `post`. Model field labels are in sentence case.
- **`RealtimeClient.disconnect()` stays disconnected.** The closing socket's own event used to start a reconnect, and
  two calls to `connect()` opened two sockets.
- **The auth client passes on the server's reason**: `code` and `fieldErrors` on refused sign-in, sign-up and magic
  link. `LoginForm` shows one method with the other a press away instead of tabs, and `@ottabase/auth` gains
  `PasswordField`, `PasswordMeter`, `checkPassword`, `EmailSent` and `SubmitButton`.
- **`useScrollSpy` marks the right heading after a jump.** It reads positions instead of an observer's events; its
  `rootMargin` option is now `offset`, in pixels.
- **`errorPresentation: 'inline'`** reports a query's error without a second notice, for components that show it
  themselves.
- **`relativeTime(date)`** in `@ottabase/utils/timezone`: "3 hours ago" in the person's locale. It replaces four private
  copies, one of them `ago` in `@ottabase/alerts/react`.
- **The users API says who runs the platform**: `systemRoles` and `platformAdmin` on `GET /api/admin/users` and
  `/api/admin/users/:id`, worked out from system roles as the session does.
- **Every titled button keeps its pointer.** `globals.css` gave the help cursor to anything with a `title` or an
  `aria-describedby`, buttons and fields included.
- **A renamed column keeps its data.** Init could not tell a renamed column from a removed one, so it added a new, empty
  column, and allowing destructive changes then deleted the old one with everything in it. A package can now declare the
  rename in its manifest (`renameMap: { notes: { body: 'content' } }`), and init renames the column in place, without
  `allowDestructive`. Where init already ran without the entry, it copies the old values once into the rows whose new
  column is empty or at its default. A destructive run now deletes columns last, after the custom migrations, deletes
  nothing if any step before that failed, keeps the indexes and triggers a migration made (except those that name a
  deleted column), and names what it deleted (`columnsDropped`) instead of answering "No changes detected". A migration
  that inserts into a table now still sees the columns about to be deleted. The `ottabase-migration` skill told agents
  to edit the model and run init again, which lost the data in a deployed app; it now explains the rename.
- **Comments can be checked before they go live.** A signed-in member's comment used to publish at once, with no check;
  only a guest's waited. `configureComments({ moderator })` (`@ottabase/comments/moderation`) registers a function
  `Comment.create()` asks about every comment that would start `active`: a hold starts it `pending` in the moderation
  queue, like a guest's. A moderator can only make a comment wait, and one that throws, times out or has no opinion
  changes nothing. `createDecisionModerator` builds one over a decision model with `spam` and `abuse` questions, to
  which a host adds its own (a spoiler rule) and its own context. otta-web ships it over Cloudflare's Clef 2 in
  `worker/lib/comment-moderation.ts`, **off by default**: `COMMENTS_AI_MODERATION=true` turns it on, inside a budget of
  `COMMENTS_AI_MODERATION_PER_MINUTE` calls across the app (default 30) kept in KV; past the budget the model is not
  called and members' comments wait for a person until the next minute, and without KV it does not run. Not yet run
  against the live model.
- **`AiClient.decide()` in `@ottabase/cf/ai`.** Ask a Workers AI decision model (Clef 2 by default) up to 64 yes/no,
  pick-one or score questions about one piece of content and get a probability per answer. For moderation, routing,
  tagging and scoring; it writes no text, so it is not an `@ottabase/ottaai` task model.
- **Agent access: `@ottabase/mcp`.** An app's records as tools for AI agents. `/api/mcp` is a remote MCP server
  (stateless, the official SDK, modern and legacy revisions): Claude Code, Cursor or a script connects with a personal
  API key and acts as that person inside the organization the key was issued in, with their permissions there, RLS,
  every rule of the CRUD route (publish gate, plan and status strip, taxonomy gate) and an `agent:<tool>` audit row per
  call. Tools: `list_models`, `describe_model`, `query_records`, `get_record`, and, for a key with the write scope on a
  model that allows it, `create_record`, `update_record`, `delete_record` and `run_action` (a model's `adminActions`,
  with `permission` and `when` checked again). Agent keys carry their own scopes, `agent:read` and `agent:write`: a key
  minted for something else (`read`, `write`, `*`) is refused, so agent access is always a deliberate grant. What
  reaches an agent is one list, `agentModels` in `ottabase/packages/mcp.ts` (otta-web: posts read only with two row
  actions, todos read and write, declared `personal` because its rows are user-scoped; the wiring test refuses a
  user-scoped model without that declaration). The same key works on `/api/ottaorm/*` for those models, described by
  `GET /api/openapi.json`, and a keyed REST call writes an `agent:rest:<method>` audit row from the path alone. Platform
  authority is never delegated: a key carries only its organization's grants, never `system`, so a platform owner's key
  sees what a member sees. A filter, sort, search or unique lookup on a field the model does not describe is refused, so
  hidden columns cannot be probed. Read-only mode refuses an agent's writes per call and keeps reads going. One call per
  request: a JSON-RPC batch is refused, so the per-key limit counts every tool call. An organization's two-factor policy
  holds a key or token as it holds a session. The profile gains an **Agent access** card (create a read-only key, copy
  the Claude Code and Cursor setup, revoke). Kept by the `saas` preset; `otta strip mcp` takes it all.
- **"Connect" for agents: `@ottabase/oauth-server`.** An OAuth 2.1 authorization server for the app's MCP route, so
  Claude, ChatGPT and Cursor connect from the server URL without a pasted key. `/api/mcp`'s 401 names it (RFC 9728);
  clients identify themselves with a Client ID Metadata Document or register (RFC 7591); the person agrees on the app's
  consent page at `/oauth/authorize` and picks the organization; the client gets an access token (`oat_`, one hour) that
  resolves exactly like a personal key (same membership check, same grant, same limiter, same audit with the client's
  id), and a refresh token that rotates on every use (a reused one revokes the whole grant; a replayed code does too,
  but only after PKCE proves the caller once held the verifier, so a stranger's replay cannot revoke the rightful
  holder's grant). The server's required scopes (`requiredScopes`, default the default scopes) are in every grant and
  shown locked on consent, so a connected agent can always at least read. PKCE S256 only, exact redirect matching
  (loopback ports aside), tokens and codes stored only as hashes, codes single-use and bound to client, redirect,
  challenge, scopes, resource, person and organization. A request the server refuses is shown on the consent page with a
  button back to the client, never followed on load (anyone can register a client, so that would be an open redirect),
  and the page cannot be framed. The profile gains **Connected apps** (disconnect revokes every token of that app).
  Read-only mode issues no tokens; issued ones read until they expire. Kept by the `saas` preset. Also: `/api/mcp` and
  the OAuth wire endpoints now answer their own CORS preflight, so browser-based MCP clients reach them (the app's
  `/api` preflight used to answer for them, with its restricted origins).
- **The in-app assistant: `POST /api/ai/assistant`.** One question, answered by the model through the same agent tools,
  read only, as the signed-in person in their current organization (a new `agent` AI task declaring the `tools`
  capability). The tool loop and the provider's replay copies stay on the server. Three questions a minute per person,
  counted by a rate limit binding of its own (`OBCF_RATE_LIMITER_ASSISTANT`, in every env block, required in production:
  each question is up to six model calls on what may be the platform's key). A reply that was cut off or came back empty
  is an error, not an answer, and a store failure inside a tool ends the question as that failure, never as a
  model-written apology. The AI demo page has an Assistant tab.
- **Tool calling in `@ottabase/ottaai`.** `tools` and `toolChoice` on a call, tool calls and `finishReason` on the
  result, and `runWithTools({ complete, messages, tools, execute })` for the loop, bounded in steps, in tool calls per
  reply and in the tool output it sends back, with the tokens of every step added up in `usage`; the last allowed call
  is sent with `toolChoice: 'none'`, so the model spends it answering instead of asking for tools that will not run.
  Wired for OpenAI, Groq, Mistral, Azure, Anthropic and Google AI Studio (verified against each provider's docs, not yet
  against live keys); refused with `CAPABILITY_UNMET` on routes without tool support. A task must declare
  `requiredCapabilities: ['tools']`.
- **`fieldsToJsonSchema` in `@ottabase/ottaorm`.** A model's fields as JSON Schema for reads, creates and updates: casts
  first, nullable columns allow `null`, hidden and password fields never, and the write schemas leave out what the
  server or RLS stamps.
- **API keys get their own rate limiter.** `OBCF_RATE_LIMITER_API_KEYS`, 120 a minute per key, in every env block of
  `wrangler.jsonc` (an agent sends one request per tool call; the shared limiter's 10 ended a session in seconds).
  Required in production, like the uploads limiter.
- **`otta add` prints a package's note.** An `ottabase` descriptor may carry `note`: one line printed under the plan
  when `otta add` wires the package, for something to know before going on (Tower uses it: one Tower watches every app).
  Not printed once the package is already wired.
- **Two mail streams, and Cloudflare Email Service for the transactional one.** Mail now leaves an app as
  `transactional` (sign-in links, resets, invites, receipts, ticket replies, alerts) or `bulk` (campaigns, newsletters,
  lifecycle sequences, status page posts), and each stream resolves to its own provider. `@ottabase/email` gains
  `createCloudflareMailer({ binding })` over a Worker's `send_email` binding (no API key) and one rule for which
  provider a stream uses: `pickEmailProvider` (`@ottabase/email/streams`, pure and browser-safe) and
  `resolveMailer(env, { stream, provider })`. Cloudflare accepts transactional mail only, so **the bulk stream never
  resolves to it**, by default or by name; SES, Resend and SMTP carry both. `EMAIL_PROVIDER` and `EMAIL_BULK_PROVIDER`
  name a stream's provider when several are configured (a named provider is never swapped for another), and
  `EMAIL_BULK_FROM` gives bulk mail its own sender. otta-web: the `OBCF_EMAIL` binding ships commented out in
  `wrangler.jsonc` (onboard the domain, uncomment it, and an app needs no third party for transactional mail);
  `resolveAppMailer(env, { stream })`; Admin → Infrastructure → Email shows which provider each stream resolved to and
  sends a test down either.
- **Cloudflare Email Service bounces reach the suppression list.** Cloudflare has no bounce webhook: it publishes
  delivery events to a Queue. `@ottabase/postmaster` gains `parseCloudflareEmailEvent`, `isCloudflareEmailEvent` and
  `createProviderEventRecorder` (what the Resend and SES webhooks already did, as one function), and otta-web's
  `queue()` handler records those events beside its jobs (`withProviderEvents`). A hard bounce or a complaint becomes a
  `*` suppression, so the provider that sends your list mail stops mailing an address the transactional one found dead.
  The event subscription is yours to create (`packages/postmaster/README.md`).

- **`@ottabase/cf/ai-search`: Cloudflare AI Search, wrapped.** Managed hybrid search (vectors plus keywords) and answers
  written from the matching chunks, over documents you upload. `createAiSearchClient({ instance, prefix? })` gives
  `search`, `ask`, `upsert`, `remove`, `list`, `stats` and `sync`. `sync` makes the index hold exactly a list of
  documents: it uploads only what changed (by a content hash in each item's metadata, since ingestion is billed by the
  token), deletes what is gone, refuses an empty list unless told, leaves items still indexing for the next run, and
  stops at the first failed write so the next run resumes. A prefix scopes a client: its writes are stamped with it and
  every search carries a folder filter the caller cannot replace. `openAiSearchInstance(namespace, config)` gets an
  instance or creates it on first use. Writing items needs the namespace binding (`ai_search_namespaces`); the
  single-instance binding cannot upload. otta-web's `env.demo` binds `OBCF_AI_SEARCH`.
- **The docs answer questions, not only keywords.** `apps/otta-docs-mcp` keeps the docs in an AI Search instance too (a
  cron every 15 minutes syncs it, uploading only pages that changed). `search_docs` searches by meaning and keyword and
  falls back to the bundled keyword index without the binding, on a failure, or on no hits. New HTTP routes:
  `GET /api/search` (sections with GitHub links at their headings) and `POST /api/ask` (a short answer written from the
  docs, with its sources), open CORS, limited per address. The docs viewer (`@ottabase/docs`) takes an optional `search`
  (`createRemoteDocsSearch(endpoint, { resolveSlug })`) and shows "Found in the text" under its title filter; otta-web
  turns it on with `VITE_DOCS_SEARCH_URL`, off by default.

- **`otta add` brings a package's later release into an app without losing its edits.** It records the template each
  copied `app/` file came from (`apps/<app>/.ottabase-templates.json`) and, on the next add: replaces an untouched copy
  with the new template, merges the template's changes into an edited copy with `git merge-file`, or writes conflict
  markers where both changed the same lines (and says so). Pages and routes a release adds are inserted into the
  package's existing client entry, and new tables join its schema re-export line, where both used to be skipped.
  `otta strip` forgets the stripped packages' templates.
- **Typed endpoints: one declaration for both sides of a custom route.** `@ottabase/utils/endpoint` gives
  `defineEndpoint({ method, path, input, output: returns<T>(), outputSchema? })`; the path's `:params`, the input (any
  zod-like or Standard Schema parser: the browser sends its input type, the handler gets its output type) and the
  response are typed from that value, with no codegen. The Worker serves it with
  `endpointHandler(endpoint, handler, { guard })`: the guard (identity, say) runs before any body is read, then the path
  match (404 otherwise), the input (400 `VALIDATION_ERROR` with field errors), the handler, and the optional
  `outputSchema` strips what the type does not name. The browser calls it with `useEndpointQuery` (GET only, keyed on
  params and input, URL built when the query runs) / `useEndpointMutation` (the rest) from `@ottabase/ottaorm/client`;
  `endpointQueryKey` names the cache entry. otta-web's sessions routes are the first: `ottabase/endpoints/sessions.ts`,
  served by `me-sessions.ts`.
- **Four more rules in the root lint config, for what AGENTS.MD only said in prose.** `ottabase/no-node-only-imports`
  (`fs`, `child_process`, threads in edge or browser code, followed one re-export deep), `ottabase/headless-root` (a
  package root that reaches `react-dom` or the UI kit, checked one import deep), `ottabase/sanitized-inner-html`
  (`dangerouslySetInnerHTML`, JSX spreads and `createElement` included, without one of the exported sanitizers) and
  `ottabase/no-raw-d1` (any touch of a D1 binding in app server code beyond a presence check). Type-only imports pass.
  They cover Ottabase Pro under `packages/pro` too, and its templates once copied into an app. Sanctioned files carry
  their reason in the config; a test lints snippets to prove each rule fires and each evasion fails. The root lint
  config is now a Turbo input, so changing it re-runs every lint. `@ottabase/utils` no longer re-exports its Node-only
  `file` and `git` modules from the root.
- **Passkeys and two-factor sign-in, in `@ottabase/auth`.** Passkeys (WebAuthn: ES256, RS256 and Ed25519, user
  verification required, attestation `none`) sign in without a password or a code. An authenticator app (TOTP, RFC 6238)
  or a passkey turns two-factor on: every password, magic-link and OAuth sign-in then asks for a code, a passkey or one
  of ten single-use recovery codes (80 bits each, issued when two-factor turns on, gone with the last factor). Web
  Crypto only, no new dependency in the package. One table, `authenticators` (core, denied to generic CRUD, one
  authenticator app per person); TOTP secrets sealed under `AUTH_FACTOR_KEY` (else `AUTH_SECRET`; rotating it breaks
  authenticator apps, which then answer `AUTHENTICATOR_UNREADABLE` and leave recovery codes and passkeys working).
  **Upgrading: run init straight after the deploy** (`POST /api/ottaorm/init` with `MIGRATION_SECRET`): every password,
  magic-link and OAuth sign-in looks at `authenticators`, so nobody can sign in until the table exists (an admin whose
  session is already open can still reach Admin > Migrations). A database set up before 2026-10-13 still holds an older,
  empty `authenticators` table from the Auth.js adapter: init then reports `success: false`, sign-in works, and
  two-factor and passkeys answer 500. Run `DROP TABLE authenticators` on the database, then init again. Allowing
  destructive changes instead rebuilds every table whose columns drifted, not only this one, and drops the columns it
  rebuilds without: use it only if the plain init's "Detected removed columns" lines name `authenticators` alone.
  Guesses are limited race-free in D1: five per pending sign-in, thirty an hour per account; a passkey is never blocked.
  Changing a factor needs a sign-in under fifteen minutes old, measured from the session's `authAt`, which a password
  change does not refresh. Every failure answers a stable `code`. otta-web gets `/login/two-factor`, and `/security`
  (password, authenticator app, recovery codes, passkeys) with Profile and Sessions in one settings shell; the login
  page gets a passkey button; the `user.factor.changed` event goes on the bus. Passkeys need the app at a domain or
  `localhost`, never an IP address.
- **A package can require two-factor sign-in.**
  `auth.secondFactorRequiredFrom(env, { userId, organizationId, signInMethod })` on a kernel manifest returns the time
  from which a person working in that organization must have it on. Past that time their session reaches `/api/auth/*`
  and `/api/users/me` (to switch organization) only, and the app keeps them on `/security` until it is on.
  `bumpOrganizationVersion` makes every member's session re-read the rule with one write.
- **`@ottabase/ui` hooks and CopyButton.** `@ottabase/ui/hooks` (also in the barrel): `useClipboard`, `useClickOutside`,
  `useDebouncedValue`/`useDebouncedCallback`, `useLocalStorage` (JSON, synced across hooks and tabs) with
  `getStorageValue`/`setStorageValue`, `useHotkeys` with `parseShortcut`, `useMediaQuery`, `useReducedMotion`,
  `useElementSize`, `useMergedRef`, `useScrollSpy` and `useLatest`. `CopyButton` copies a value with an optional toast.
  The repo's hand-written copies (menus, data table, spotlight, list searches, copy buttons) use them now.
- **`@ottabase/ui` inputs.** `NumberInput` (typed freely, clamps on blur, arrow and Shift stepping, prefix, suffix,
  thousands, a hidden input for `name`), `PasswordInput` (show/hide, optional requirements checklist), `FileInput` (drop
  zone, size limit, image preview) and `ColorInput` (hex with a picker and swatches); `Textarea` takes `autosize` with
  `minRows`/`maxRows`. Forms' FormField and the auth, admin and demo pages use them.
- **`@ottabase/ui` display blocks.** `DataList`, `LoadingOverlay`, `Indicator`, `Highlight`, `ShowMore`, `OverflowList`,
  `TableOfContents` (scroll spy; docs and legal use it) and `DiffView` (line, field or precomputed diffs; the audit log
  shows changes with it). Read-only JSON screens show `JsonEditor` in `readOnly` mode. Each block has its own entry, and
  `/demo/ui` has a Building Blocks section.
- **`@ottabase/ottadate/react`.** Controlled React components for the date, range, date-time and fuzzy pickers, with a
  hidden input for `name`. React is an optional peer; the core entry does not import it.
- **`user.seen`: the bus hears that an account is in use.** A session lasts weeks, so sign-ins say little about who
  still uses the app. `@ottabase/auth` gains `onSession` (called when `GET /session` finds a signed-in user, awaited,
  never able to fail the read), and otta-web uses it to emit `user.seen { userId, email }` at most once an hour per
  account per isolate. A package that counts activity subscribes; with no subscriber it costs one map lookup.
- **Building your app on Ottabase: local changes that survive updates.** `docs/BUILDING_ON_OTTABASE.md` is the model for
  an app repo that keeps pulling Ottabase forward: who owns which paths, the order to try when changing behavior
  (config, your own files, extension points, the package last), and how a change to Ottabase's own code is recorded: a
  row in `OTTABASE_LOCAL.md` (`patch`, or `owned` for a whole file you keep or delete) and an `ottabase-local: <id>`
  comment at the code. AGENTS.MD gains the matching rules for agents.
- **`ottabase-update` ships its scripts, keeps recorded changes and maps what an update lost.** In the skill's
  `scripts/`, plain Node and git: `apply.mjs` (file-by-file three-way apply; lands changes in apps renamed in
  `.ottabase-upstream.json` `apps`; leaves `owned` paths alone; cleans the index the three-way fallback leaves pointing
  at the clone), `check.mjs` (fails when a recorded patch has no marker left in the code, or a marker has no row; a repo
  with neither passes) and `regression-map.mjs` (every line the app had added since the old base that is gone after the
  update, by file and area). The runbook runs the check before and after, reviews the map before the report, and records
  the upstream commit's date (`committedAt`) next to its id in `.ottabase-upstream.json`.
- **`ottabase-downstream`: taking an app's changes back.** The mirror of `ottabase-update`, for someone who maintains a
  framework repo and an app built on it (their own, or one they were given access to). It reads their clone of that app
  in the git-ignored `.downstream/<app>`, starts from the app's `OTTABASE_LOCAL.md` ledger and its difference from the
  Ottabase commit it is on, sorts each change (take, leave, already here), and ports the generic ones by intent: nothing
  merged or cherry-picked, nothing of the app's identity. `.ottabase-downstream.json` records the app commit last
  reviewed, so the next review starts there.
- **`otta pro update` records the release it pulled.** In a repo that keeps `.ottabase-upstream.json` (the
  `ottabase-update` skill's record), the command sets `pro` to the new tag with its commit date, so the skill does not
  start a later Pro update from a tag the command already moved past. A repo without the file is left without one.
- **Account policy settings: `signupRole` and `oauthClaimsUnclaimedUsers`.** `features.authBehavior.signupRole`
  (`'owner'` by default) is the RBAC role a self-registered user gets in their own organization; `'member'` gives the
  `member` role (`viewer` where an app has no `member` role), so ordinary sign-ups have no admin area.
  `features.authBehavior.oauthClaimsUnclaimedUsers` (`false` by default; the `@ottabase/auth` option of the same name)
  lets an OAuth sign-in take over an existing user only when nobody has claimed it (no password, no linked sign-in) and
  the provider verified the email, for apps that create users ahead of an email invite; anything else still gets
  `OAuthAccountNotLinked`. Both are config-file only (no env override). otta-web reads the role through
  `signupRoleFallbacks()` for password sign-up and first OAuth or magic-link sign-in; the first user stays owner.

- **The docs as an MCP server.** `apps/otta-docs-mcp` serves this documentation to AI assistants at
  `https://mcp.ottabase.com/mcp`: `search_docs`, `get_doc` and `list_docs`, read-only, no account. The corpus is the
  pages `llms.txt` indexes plus the agent skills, cut into sections and indexed by word at build time, so a request
  reads postings and takes about a millisecond of CPU. Stateless on the official MCP SDK (the 2026-07-28 revision, and
  2025-era clients through its fallback); a page for people at `/`. Ottabase's own server, not part of an app:
  `deployable: false`, so CI and forks leave it alone. `@ottabase/scripts` exports its `gen-llms` collectors
  (`@ottabase/scripts/gen-llms`) for it.
- **Report this problem, from the error itself.** With Helpdesk (Ottabase Pro) installed, otta-web's crash screen, an
  inline API error and a server-error toast offer to report it: `/support` opens with a request already filled in (what
  failed, the status, the page, the time, the request id). A crash or a 5xx gets the button; a 4xx, a network failure, a
  501 and a 503 do not. Without Helpdesk nothing shows.
- **Fleet reports an app's users and its icon.** `users: { total, last24h }` (the sign-ups in the 24 hours before the
  report) and `icon` (`sources.icon`; otta-web passes its home brand kit's, through the new `homeBrandKit` brand helper
  Campaigns reads too). `GET /api/fleet/report?users=0` leaves the counts out, for a poller that asks every few minutes.
  `users.created_at` is indexed, so the 24-hour count reads a range.
- **One deploy, wherever it runs: `otta deploy` in Cloudflare Workers Builds, GitHub Actions and a terminal.**
  `otta deploy <app> --ci` is the build and deploy only (no login, nothing created, no secret touched), and both GitHub
  workflows now run it instead of keeping their own copy of the rules. How an app builds comes from its
  `cloudflare-config.json` for every deploy: `buildCommand`, then `workerBuildCommand` (OpenNext, so a Next.js app such
  as otta-landing deploys with `otta deploy` too), `verifyPaths` checked before wrangler runs (with a hint by `appType`
  and what the folder holds when the output is missing), `wranglerEnv` as the default env and `healthCheckPath` for the
  check, four tries of ten seconds each, any answer below 400 passing. Only the workspace packages the app depends on
  are built; `--all` builds every app's in one turbo run, deploys each, reports each (in GitHub, in the job summary) and
  fails at the end if one failed. `--plan` prints that decision as JSON, the GitHub matrix. `--changed-since <ref>`
  deploys only apps a file under their watch paths changed for (the app, every workspace package it reaches, the root
  build files; `--watch-paths` prints them for Workers Builds), and deploys when git cannot tell. `#skipdeploy` in the
  commit message skips `--ci` and `--plan` runs in Workers Builds and GitHub alike; `--force` overrides.
  `--preview <id>` deploys env.preview as its own Worker `<name>-<id>` and `--delete-preview <id>` removes it.
  `--config-only` writes `wrangler.<env>.jsonc`, every value filled and checked, and stops, for a pipeline that builds
  and deploys its own way. In CI, values come from `--set`, `OTTA_DEPLOY_VALUES` (one JSON object: GitHub's
  `toJson(secrets)`, taken out of the environment by the launcher before anything loads, so no build or dependency sees
  it) and the environment; every missing name, the manifest's `requiresSecrets` included, is listed at once before
  anything builds. `requiresSecrets` are the build's own values (blackbox's `BLACKBOX_UPLOAD_TOKEN` for its `postbuild`
  source map upload): exactly those reach the build scripts. Placeholders are read from wrangler.jsonc's syntax tree (a
  commented-out line is never one; a value with a quote or a backslash is written escaped). `otta start --env` reads the
  manifest the same strict way. Versions are tagged with the CI commit (`WORKERS_CI_COMMIT_SHA`, `GITHUB_SHA`) when git
  cannot tell.
- **Turnstile on every public form.** Cloudflare's bot check, free and invisible for most people, guards password
  sign-in, the magic link, register, password reset, verification resend, protected post unlock, anonymous comments, the
  landing lead form and (Pro) the newsletter and status page subscribe forms. `@ottabase/cf/turnstile` is the server
  check (`requireHuman`, `verifyTurnstile`, `TURNSTILE_TEST_KEYS`): the token in `X-Turnstile-Token`, single use, bound
  to the form's action and the page's hostname, 403 `TURNSTILE_FAILED`. `@ottabase/ui/turnstile` is the browser side
  (`useTurnstile(action)`: the widget, shown only when Cloudflare wants a click, and `headers()` for the submit). In
  otta-web, `guardPublicForm` (the rate limit, then Turnstile) and `TURNSTILE_ACTIONS` (`ottabase/turnstile.ts`); the
  Worker adds `<meta name="turnstile-site-key">` to every document. Off until `TURNSTILE_SITE_KEY` (a var in every env
  block) and `TURNSTILE_SECRET_KEY` (a secret) are both set; Admin, System readiness shows both. When Cloudflare is
  unreachable, forms that mail or create refuse with 503 and password sign-in goes through, logged, behind its rate
  limit. Demo at `/demo/cloudflare/turnstile` with Cloudflare's test keys; setup in `docs/CLOUDFLARE_DEPLOY.md`.
- **Anonymous comments.** A signed-out visitor can comment on a post that allows comments, with a name and an optional
  email (stored for the site owner, hidden from every read and never queryable), after Turnstile and a per-IP limit. A
  guest comment starts `pending`; Admin, Content, Comments is the moderation queue (approve, hide, delete). Pending and
  hidden comments are listed to moderators only.
- **One mail per address per minute** for the magic link, password reset and verification resend; a repeat inside the
  minute answers as if it had sent.
- Register signs the new account in itself (Origin and CSRF checked like sign-in) and returns the session, instead of
  the page making a second sign-in call; `completeSignIn` in `@ottabase/auth/backend` is the shared tail.

- **Images render at the size the screen needs.** Content keeps an uploaded image as a `StoredFile`
  (`{ key, width, height, variants }`) or an outside address as a string (`FileSource`), never a stored URL.
  `@ottabase/utils/media` is the one home for the key format, the variant widths and the URL base: `configureMedia` (the
  Worker per request, the SPA at boot, otta-landing before it reads), `imageSources` (`src`, `srcSet`, `width`,
  `height`), `fileUrl`, `storedFileOf`, `isStoredFile`. Editor blocks, the blog (hero, og image, photo journal, series
  cover), landing pages, menu items, the media library and its lightbox all render through it with a `sizes` for their
  layout, so a reader gets the 640px or 1600px WebP instead of the upload, and changing `R2_PUBLIC_URL` moves every
  image at once. og:image, JSON-LD, feeds, the favicon and blog exports use the original's absolute URL (not every
  client takes WebP).
- File views carry `srcSet`; a media library pick carries `file`, the `StoredFile` content stores (null for a private
  file, which content refuses).

- **One files system.** Three buckets by who may read: `OBCF_R2` (public: every object in it is public, served from
  `R2_PUBLIC_URL`, a custom domain in production and `/api/files/public` otherwise), `OBCF_R2_PRIVATE` (members and
  owner files, system artifacts) and `OBCF_R2_VAULT` (backups). `createFiles` in `@ottabase/ottaupload/server` is the
  only writer of user files. Purposes are declared in manifests (`files`: audience, a sniffed type allow-list, size cap,
  variants, `svg`, `server`). The real type is read from magic bytes, metadata is stripped in code before anything is
  stored (JPEG orientation kept; AVIF re-encoded to WebP through `OBCF_IMAGES`, refused without it), thumb, card and
  full WebP variants are made at upload, keys are `<appId>/<purpose>/<id>.<ext>` and never overwritten. Quotas per
  organization (`FILES_QUOTA_MB`), signed private links (`FILES_SIGNING_SECRET`), and public URLs always absolute
  (`AUTH_URL` when `R2_PUBLIC_URL` is relative). Routes: `POST /api/files`; `GET|HEAD /api/files/public/*` (ETag and
  304, Range, immutable caching); `GET|HEAD /api/files/:id[/:variant]` (an audience check or a signed token);
  `PATCH|DELETE /api/files/:id`; `POST|DELETE /api/files/:id/quarantine` (a public file leaves the public bucket and its
  URLs are purged when `CLOUDFLARE_FILES_ZONE_ID` and `CLOUDFLARE_PURGE_API_TOKEN` are set; audit-logged);
  `PUT|DELETE /api/users/me/avatar`. Uploads have their own limiter, `OBCF_RATE_LIMITER_UPLOADS` (60 a minute). Raster
  images and video are served inline, everything else as an attachment, all with `nosniff` and a sandbox CSP.
  `docs/CLOUDFLARE_DEPLOY.md` covers the buckets, the custom domain, the Transform Rule, Cloudflare's CSAM Scanning Tool
  and a separate domain for user content.
- **Account and lead events on the bus.** `user.created` (credentials, OAuth, magic link, the bootstrap owner; sent once
  the account is complete), `user.verified` (only when `emailVerified` goes from null to a time) and `lead.created`
  (from `landing:notify-leads`, once per lead, with its own `announcedAt` marker so a failing digest never holds an
  event back). `@ottabase/auth` takes an `emit` option: packages never import the app bus (ADR-6).
- **`rel="ugc nofollow noopener"` on user content.** `markUgcLinks` in `@ottabase/utils/sanitize` and a `ugc` mode on
  the renderers; organization blog posts use it.
- **CrudHub, the generic admin data screens.** A model joins with
  `static admin = { enabled, scope, readOnly, permissions, listFields, searchField, titleField, routes, relations }` and
  appears at `/admin/crudhub`: a directory grouped Core / packages / App with lazy row counts, a server-paged list
  (search, column menu, typed empty values, short ids, JSON viewer, URL cells, Copy ID with a row flash, bulk actions,
  remembered page size, sort and columns), a details page with a "Related" section, and create / edit forms that are
  dirty-gated, switch the URL to the edit page after a create and ask before leaving unsaved changes.
  `static adminActions` declares server-only row actions whose `when` is checked again before they run.
  `/api/admin/crudhub` reuses secure CRUD (same caps and RLS), audit-logs every write with field names only, and refuses
  the grant and auth tables (`CRUDHUB_DENYLIST`) whatever they declare. Posts, comments, media and organizations are
  opted in read-only, since their writes need the public route's guards.
- **A chainable query builder.** `Model.query()` compiles to the existing where object: `where` with operator names or
  symbols, `orWhere` branches and callback groups, `whereIn` / `whereNotIn` / `whereNull` / `whereBetween`, escaped
  `whereContains` / `whereStartsWith` / `whereEndsWith`, `search`, `with('tags.category:id{name}')` (nested eager
  loading with projections, `loadRelations`), `select`, `withTrashed`, `makeVisible`, and the terminals `first`,
  `firstOrFail`, `get`, `paginate`, `count`, `exists`, `pluck`, `pages`, `chunk`. New where operators `$nin`, `$null`,
  `$contains`, `$startsWith`, `$endsWith` (LIKE escaped, 48-byte cap). `attachPivot`, `detachPivot` and `syncPivot`
  write many-to-many rows (`syncPivot` diffs, in one D1 batch), and `BaseModel.batch` takes bound `{ sql, params }`
  statements.
- **Per-user locale and timezone.** `users.locale` beside `users.timezone`, both in the session snapshot, validated with
  `Intl` on `PATCH /api/users/me` and filled on sign-up from `request.cf.timezone` and `Accept-Language`
  (`requestLocaleDefaults`). `formatDateForUser` / `formatNumberForUser` in `@ottabase/utils/timezone` follow them, and
  ui-datatable and the forms package use them. The profile has a "Language and region" card.
- **A sessions page.** `/sessions` lists every signed-in device (browser and OS, masked IP, city, a name) from KV key
  metadata, renames inline, revokes one, or signs out all the others. Ids are opaque HMACs. `listUserSessions`,
  `renameUserSession`, `revokeUserSessionById`, `revokeOtherUserSessions` and `purgeUserSessions` in
  `@ottabase/auth/backend`. A 401 for a revoked session carries `X-Session-Ended: revoked` and lands on
  `/login?notice=session-revoked`.
- **URL notices.** A redirect carries a code (`withNotice(url, 'email-verified')`), never text. The root handler toasts
  a registered code once and strips it; a page shows its own with `useNotice` or, from a package, `claimNotice` in
  `@ottabase/kernel/client`. Packages declare codes in their client descriptor (`notices`, carried by `otta add`).
- **System readiness on `/admin`.** Platform admins see every declared setting and binding by package (described, masked
  previews for non-secret vars only, a copyable `wrangler secret put` for a missing secret) and every health probe under
  a timeout, collapsed to one line when all is well. `runReadiness` and `registry.envDeclarations()` in the kernel;
  `GET /api/admin/system/readiness`.
- **Which build is running.** The `OBCF_VERSION` version metadata binding (every env block), `readDeploymentVersion` in
  the kernel, deploys tagged with the short commit by CI and `otta deploy`; readiness and the Fleet report show it.

- **The otta-context schema, version 2, as its own package.** `@ottabase/context` is the one place the shape of
  `/.well-known/otta.json` (and Ottabuzz's `context.json`) is defined: no dependencies, so Ottabuzz and Imageine read
  through it and the shape cannot drift. Version 1 fields stay where they were; version 2 adds the plans as data, a
  brand block, a founder block with photo and handles, the facts a directory asks for, feed and link addresses, the
  press kit's copy, screenshot captions and a content hash (`contextHash`, the same facts give the same hash whoever
  wrote the file). `defineProduct` clamps, `ottaJson` writes (`scope: "owner"` keeps `neverClaim` and the brief in),
  `parseOttaJson` reads any version leniently, `founderJson` is the manifest of one person and every product,
  `fetchOtta` reads with ETag and says whether a file changed, `inherit` is the inherit-or-pin merge, `ottaJsonUrl`
  turns a pasted address into the file's. `@ottabase/discover` now depends on it: the route carries the hash as its ETag
  and answers 304, an `owner` key (`?key=`) serves the owner copy uncached with the key kept out of the file, the
  JSON-LD carries the founder as a Person with their profiles, and `brandFromTheme` reads the brand block off a Brand
  Engine theme so colours and type are never typed twice.
- **Vault snapshots the bucket too.** With `objects` in `createVault` (otta-web passes it, leaving out the `og/` cache),
  every backup lists the bucket's objects beside the tables and keeps each object's bytes once per etag under
  `vault/<appId>/_objects/`, so an unchanged bucket costs nothing to snapshot again. Restore puts the listed objects
  back (skipping the ones that still match), pruning drops the bytes no remaining backup names, and the admin row shows
  the file count and size. `objects: false` on a backup or restore leaves the bucket out of that run.
- **Social images.** `@ottabase/og` draws the 1200 by 630 card a shared link shows: a bounded card (title, subtitle,
  eyebrow, author, date, colors, logo, background image) rendered from an HTML template through Browser Rendering, kept
  in R2 under the card's hash, served by `GET /api/og/image?…&sig=` where the signature is the app's (HMAC of the card
  under `AUTH_SECRET`), so the public route draws only what the app asked for. `ogImageUrl()` emits the URL; `defaults`
  fill the brand name, logo and primary color from the brand kit; `template` and `version` swap the look. otta-web uses
  it for every blog post without a hero image, with the post's excerpt, author and date.
- **The lean starter.** `otta new web my-app --minimal` (or `--preset blog`, `--preset saas`; `otta presets` lists them)
  scaffolds otta-web stripped to what the preset keeps: the core (auth, organizations and RBAC, the admin shell, Brand
  Engine, the app's own package) is never stripped, the demo gallery always is. A new app also gets its own Cloudflare
  resource names, its `.env.example`, and a starter home page. `otta strip <demo|package> my-app` is the inverse of
  `otta add`: it removes the wiring `add` wrote plus what the app declares as the key's in `ottabase/footprints.json`
  (files, dependencies, the keys that need it) and on marked lines in shared files (`otta:only`,
  `otta:begin … otta:end`, `otta:unless … otta:end`). `otta presets check` scaffolds a preset and runs every tsconfig,
  eslint and vitest on it; CI runs it for `minimal`. `otta add <package> my-app` copies a public package's pages from
  otta-web's footprint when the package ships no `app/` folder, and the vault, alerts, webhooks, referrals, ottablog,
  comments, ottalanding and shortlinks descriptors now declare their pages and tables.
- **`otta deploy my-app`**: a first deploy straight to Cloudflare, no GitHub Actions. Creates the resources the env
  block names (`pnpm cf:setup --json --env`, new flags), fills the placeholders into a gitignored
  `wrangler.<env>.jsonc`, builds, deploys, generates and sets the framework secrets that are not set yet (`AUTH_SECRET`,
  `MIGRATION_SECRET`, `BOOTSTRAP_OWNER_SECRET`, `CRON_SECRET`, …, `AUTH_URL`), bootstraps the database when an owner is
  given, and checks `/api/health`. `pnpm cf:setup --env <name>` names the resources from that env block.
- **`otta pro update my-app`**: `git subtree pull --squash` of a Pro release tag (the newest by default), `otta add pro`
  for what is new, the release's changelog entry, and the steps left.

- `@ottabase/alerts`: operator alerts for every package. One `raise(env, { source, kind, title, severity, key })`
  reaches email, Slack, Discord, Telegram, PagerDuty (trigger and resolve share a dedup key) or an HMAC-signed webhook,
  routed per channel by a severity floor and a source filter. Repeats of the same key and state inside a cooldown are
  counted and reported on the next alert; a busy channel holds what is over its hourly limit and sends it as one
  summary; a channel can send a daily digest instead; critical alerts skip both. Failed sends retry after 1, 5, 15 and
  60 minutes from a five-minute sweep, and a 404 or a revoked token gives up at once. Channel targets are sealed with
  AES-GCM in D1 and never sent to the browser. Unhandled errors (a 5xx, a failed scheduled task, a queue job out of
  retries) become one alert per error shape per hour, unless an error tracker that alerts is installed.
  `ALERTS_EMAIL_TO` gives mail with no setup; `POST /api/alerts/ingest` takes alerts from CI with a bearer token. The
  console is at Admin → Infrastructure → Alerts, and a failing channel fails the `alerts:channels` health check.
  Packages take the engine as an `alerts?: AlertSink<Env>` option.
- `@ottabase/utils/outbound-url` (`assertPublicHttpsUrl`, `isPrivateHostname`) and `@ottabase/utils/hmac-signature`
  (`signPayload`, `buildSignatureHeader`, `verifySignatureHeader`, `generateSigningSecret`, `timingSafeEqual`): the SSRF
  policy and the signing scheme `@ottabase/webhooks` had, shared with `@ottabase/alerts`. Webhooks re-exports them under
  its old names, unchanged for callers; one verifier now checks both packages' requests. Fleet, postmaster (unsubscribe
  links and Resend webhooks), otta-web's cron guard and otta-worker's caller use its `timingSafeEqual` instead of their
  own copies.
- `@ottabase/notifications`: the system channel is gone (`SystemChannel`, `createSystemChannel`, `notifySystem`, the
  `system_notifications` table and the `enable_system` preference). Operator alerts are `@ottabase/alerts`; this package
  notifies users. The notifications demo page shows that split.

- `@ottabase/charts`: `TreemapChart` (squarified, optionally grouped into blocks, the tail folded into "Other" tiles
  that keep their sum), `RadarChart` (polygon or circle rings, an outline per series), `WaterfallChart` (changes
  floating from the running total, subtotal rows, an opening balance, connectors, signed labels) and `ScatterChart`
  (groups, bubbles sized by area, nearest-point hover with guides), each with a headless layout. Every chart now handles
  50,000+ rows: lines and bars draw through the rows holding each pixel column's extremes (M4, so spikes survive),
  sub-pixel bars and scatter points draw as one path a series, waterfalls sum runs of changes, trackers keep each merged
  bar's worst status, heatmaps batch cells by shade, Sankey merges duplicate links (and lays out in linear time),
  BarList caps at 100 rows with a count, CategoryBar folds past eight. Screen-reader tables list up to 500 rows, evenly
  spread. `/demo/charts` gains a Relationships section, treemap and waterfall examples, and, last on the page, a 5k-100k
  rows section with live render timing.
- `@ottabase/charts`: zero-dependency charts drawn to the Design System v1 chart spec. A headless root (layouts as plain
  numbers and SVG paths, scales, formatters, `fillTimeSeries`/`pivot`/`groupOther`, `toCsv`) and SVG components on
  `/react`: `LineChart`, `AreaChart`, `BarChart`, `ComboChart` (stacked and percent, a right axis, reference lines,
  bands, annotations), `DonutChart`, `ProgressCircle`, `FunnelChart` (bars, or `variant="flow"` with stacked bands by
  channel), `SankeyChart`, `BarList`, `CategoryBar`, `Tracker`, `Sparkline`, `Delta`, `Heatmap`, `CalendarHeatmap` and
  `ChartSkeleton`. Brand chart tokens for colour, keyboard navigation, a hidden data table per chart for screen readers,
  legend toggles, reduced-motion aware reveals, a `radius` scale (`none`/`sm`/`md`/`lg`, 0/2/4/8px) and PNG/SVG/CSV
  export (CSV cells that would run as spreadsheet formulas are defused). AGENTS.MD now points chart work here instead of
  Tremor.
- `ottabase-update` skill: updates an app repo built on Ottabase (and Ottabase Pro, when the app has `packages/pro`) to
  the latest release while keeping every local change. Upstream is cloned into the git-ignored `.upstream/`, and only
  what upstream changed since the app's last sync is applied; nothing is pushed or deployed.
- `@ottabase/ui` data display: `Timeline` (the Design System's event rail, dots or icon discs on one straight rail),
  `TreeView` (the WAI-ARIA tree pattern, flat, with roving focus, type-ahead and indent guides), `AvatarGroup` (overlap,
  "+N" past `max`, `total`, three sizes), `Rating` (the WAI-ARIA rating slider, half steps, fractional read-only
  display, `--rating-color`) and `VisuallyHidden`. Each has its own entry, tests and a story; `/demo/ui` shows them.
- `@ottabase/ottaselect`: `OttaTagsInput`, a Design System field of tags. Pick from suggestions (static or
  `fetchCollection`) or type new ones: Enter or a comma adds, a paste with commas or line breaks adds each part,
  Backspace highlights then removes, `onCreate` can save or refuse a tag, `maxTags`, form `name`, an ARIA combobox with
  announced changes. `OttaSelect` gets `onCreate` too: a "Create" row for search text that matches nothing.
- otta-web runs as a public demo: `wrangler deploy --env demo` (worker `otta-web-demo`, its own D1, KV, R2 and queue)
  sets `DEMO_MODE`. Mail then goes out only to people with an account (the rest is held at Admin → Dev mail), uploads
  are rate-limited per account, new accounts get a welcome mail, and a banner carries the deploy's call to action
  (`DEMO_CTA_LABEL`, `DEMO_CTA_URL`, read via `GET /api/demo/mode`). On every deploy, the metered demos (Realtime,
  Screenshots, OttaAI, the PDF playground, File upload) show an anonymous visitor a sign-up teaser that returns them to
  the page, and `/demo/pro` tours the Ottabase Pro packages, linking the pages a user can open when they are installed.
- `@ottabase/screenshot/node`: `runShots({ sizeTolerance })` leaves an existing file alone when the new shot's size is
  within that fraction of it (result `kept: true`), so committed screenshots stop churning on rendering noise.
  otta-web's `gen:screenshots` uses ±0.5% and takes `--force` to overwrite everything.
- `@ottabase/discover`: AI-readable by default. One `ProductFacts` object (`defineProduct`) becomes a `robots.txt` that
  names the AI search crawlers one by one (`OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, Googlebot, Bingbot)
  with a switch for the training crawlers, a sitemap, `/.well-known/otta.json` (the product's facts in the
  `otta-context` shape Ottabuzz serves as `context.json` and Imageine imports; `parseOttaJson` reads one back),
  Organization, WebSite and SoftwareApplication JSON-LD, and the one canonical paragraph to paste into every profile.
  `@ottabase/discover/next` gives `app/robots.ts`, `app/.well-known/otta.json/route.ts` and `<ProductJsonLd>` to a
  Next.js app; `@ottabase/discover/manifest` mounts the three files on a Worker. `apps/otta-landing` is the worked
  example: the facts come from the site settings and the published home page, so nothing is typed twice.
- `otta add` reaches into the SPA shell when a package asks: `routes` in the `ottabase` descriptor are registered in
  `src/router.tsx` (`<key><Path>Route` constants in `coreRoutes`, public or protected), and `errorReporter` is imported
  into `src/main.tsx` and handed to the root `<ErrorBoundary onError>`. A router without `coreRoutes`, or a boundary
  that already reports somewhere, is left alone and the plan says what to do by hand. `otta add pro` now installs
  Ottabase Pro with no manual wiring left. A re-run adds nothing, even after Prettier wraps a route; a path another page
  already owns is reported, never routed twice; a generated name never redeclares one of the app's constants; a reporter
  imported by hand is wired without a second import. Page paths, import paths and export names from a descriptor are
  validated (no `..`, no quotes, no reserved words) before they reach generated source.

- `@ottabase/screenshot`: automated screenshots, ported from Tuskly's docs-image script. One CDP runner (`captureShot`)
  drives a local Chrome from Node (`@ottabase/screenshot/node`: `runShots`, zero-dependency CDP over WebSocket) or a
  Cloudflare Browser Rendering session (`POST /api/screenshot/capture`, session + rate limit, same-origin paths only).
  png/jpg/webp, quality, viewport/scale, light/dark, `waitFor` and click/scroll/type/key steps; an optimization pass
  keeps the smaller encoding (sharp in Node: palette png, mozjpeg; the Images binding at the edge). Listed in otta-web
  with `/demo/cloudflare/screenshot`, `pnpm gen:screenshots` and a new `OBCF_IMAGES` binding. A shot can be one
  element's region instead of the viewport (`selector`, optionally the first match whose text starts with
  `selectorText`, plus `padding` and an `aspect` that sizes the frame down from the element's top), scrolled clear of
  sticky headers and rendered past the viewport when taller; `ignoreSpinners` serves pages that show a spinner on
  purpose.
- Design System v1 (see `docs/DESIGN_SYSTEM.md`): the brand engine defaults and the verdant preset are now the system
  itself (one green ramp, cool neutrals, Inter + JetBrains Mono, a fixed six-tone status language with
  `-text`/`-soft`/`-line` tokens, eight chart slots, the text ladder `subtle-foreground`/`faint-foreground`, explicit
  `primary-hover`/`primary-active`); `deriveColorExtras` keeps those on a kit's own hue when it sets only the base
  tokens. `@ottabase/ui-shadcn` gains `Status`/`StatusChip`, `Tag`, `EnvName`, `CountBadge`, `PremiumMark`, `LiveDot`,
  `PageHeader`, `Stat`, the one status map (`statusOf`), `Button variant="danger"` + `loading`,
  `TabsList variant="segmented"`, `DropdownMenuItem variant="destructive"`, tone-driven `Alert`/`Empty`, and a
  `terminal` room in `shadcn.css`. The admin sidebar groups pages with a lock on Premium Package entries and becomes a
  drawer on phones; the operator Worker page, the bootstrap pages and `otta add` (`Done.` / `Next:`) use the same tokens
  and words.

- `@ottabase/kernel`: the package contract. One manifest (`definePackage`) declares a package's tables, migrations,
  models, RLS policies, routes, cron and queue handlers, event subscriptions, nav, env and health;
  `createPackageRegistry` collects a list of them once and throws at boot on a duplicate key, table export, cron name or
  queue job type. `mountPackages`, `runHealth`, `applyPackageLifecycle` (install/upgrade with a KV record) and the
  client half (`@ottabase/kernel/client`: `definePackageClient`, `installedPackages`, `packageAdminPages`).
- `@ottabase/events`: a typed in-process event bus with queue fan-out. `emit()` runs inline subscribers now and
  dispatches one `events:deliver` job for `via: 'queue'` subscribers (inline when there is no queue); a throwing
  subscriber is reported and counted, never propagated; `defer()` hands slow work to `waitUntil` when offered.
- Manifests for the built-in packages: `createShortlinksPackage`, `createReferralsPackage`, `createCommentsPackage`,
  `createOttalandingPackage` (with its policies), `createOttablogPackage({ mode })` (org-mode migrations, suppressed
  indexes and policies) and `@ottabase/ottaai/manifest` `createOttaaiPackage({ strategy })` (table, model, policy).
- `@ottabase/apikeys`: API keys for an app's own customers. Hashed at rest (SHA-256), a recognisable prefix, scopes,
  expiry, revocation, `lastUsedAt` written back at most once a minute, `authenticate(request, env, { scopes })` reading
  `Authorization: Bearer` or `X-Api-Key` (401/403), an `afterVerify` hook for a per-key rate limit, and self-service
  routes under `/api/keys` (personal and organization keys). Listed in otta-web.
- `@ottabase/flags`: entitlements as a core package. Plans with features and limits, `resolvePlan` for whatever the host
  knows (a payport license, a column), operator overrides in `flag_overrides` (plan, feature, limit; app, org or user
  scope; expiring), `requireFeature`/`requireLimit` guards answering 402 `UPGRADE_REQUIRED`, `/api/flags/me` and the
  override routes, and a fail-closed client gate (`@ottabase/flags/react`: `usePlan`, `useFeature`, `PlanGate`).
- `@ottabase/meter`: usage credits as a core package. A balance per (tenant, meter) in `meter_balances`, consumed by one
  conditional D1 `UPDATE` (no read-then-write), with periods, `grant`/`topUp`/`reset`/`refund`, a `meter_usage` ledger
  pruned by `meter:prune-usage`, `requireCredits` answering 402 `CREDITS_EXHAUSTED` with `X-Remaining-Credits`, and
  `/api/meter` routes. Both are listed in otta-web's package list.
- `@ottabase/postmaster`: the half of email that is not sending. Inbound mail for Cloudflare Email Routing
  (`createInboundEmailHandler` parses the raw message with postal-mime into plain data, plus-address tag included, and
  rejects unknown mailboxes at SMTP time), a suppression list in `email_suppressions` (`*` for never, a list name for
  one unsubscribe; `suppressions.guard(mailer)` drops suppressed recipients), signed stateless one-click unsubscribe
  links with RFC 8058 headers, and Resend (Svix-signed) and SES/SNS bounce and complaint webhooks under
  `/api/email/hooks` that record hard bounces and complaints. otta-web lists it and exports the Worker's `email()`
  handler, which puts every inbound message on the bus as `email.inbound`.
- `@ottabase/vault`: backups, restore and per-tenant export. `createVault` writes every user table to R2 as NDJSON
  (rowid-paged, BLOBs as `{ "$blob" }`, the manifest written last), lists and prunes backups (never the newest),
  restores in one D1 `batch` with deferred foreign keys while tolerating dropped columns and tables, and streams one
  tenant's rows from every table carrying the tenant column. `createVaultPackage` adds the admin routes under
  `/api/vault` (restore needs `{ confirm: id }`), `GET /api/vault/export/me` for a user's own data, the `vault:backup`
  cron (`23 2 * * *`, 30-day retention) and a staleness health check. Vault is a **Premium Package**: manual backup,
  list, restore and delete are free (up to five kept backups, and `/api/vault/export/me` is always free); a license
  unlocks the nightly schedule with retention, the staleness health check, and operator export of any tenant
  (`/api/vault/export?organizationId=`). The cron handler and health probe check the license through the registry the
  routes were mounted with, so no host plumbing is needed. Admin page at Infrastructure → Vault
  (`@ottabase/vault/react`); demo keypair and license in `packages/vault/src/demo-license.ts`. Listed in otta-web and
  otta-worker, which now mount premium routes and the `/api/premium` control plane behind the operator token.
- `@ottabase/fleet`: the beacon that makes an app watchable. `GET /api/fleet/report` behind `FLEET_TOKEN` returns the
  packages and versions, each Premium Package’s license state (handed in by the host), the kernel health report,
  scheduled tasks with their last status, the newest backup and whether `POST /api/fleet/init` relays the host init; a
  source that throws is named in `errors` and the report stands. `summarize(report)` is the shared verdict (`ok`,
  `degraded`). A free package: the cockpit that watches a fleet of beacons is sold separately, outside this repository.
  Listed in otta-web and otta-worker (the Worker wires `init`).
- `@ottabase/cf`: wrappers for the bindings the framework did not cover, in the package's `Result` style.
  `VectorizeClient` (per-tenant namespace stamped on writes and queries, `scoped()`), `AiClient` (`run`, `embed`,
  `generateText`, optional AI Gateway), `BrowserClient` (quick actions: `pdf`, `screenshot`, `markdown`, `content`,
  `links`, `scrape`, `json`, with billed browser time), `WorkflowsClient` (start by id, status, pause, resume,
  terminate, restart, events) and `AlarmQueue` (many named timers multiplexed over a Durable Object's one alarm).
  Subpath exports `./vectorize`, `./ai`, `./browser`, `./workflows`, `./durable-alarms`.
- `otta add <package> [app]`: one command wires a workspace package into an app: the `workspace:*` dependency, a
  composition under `ottabase/packages/<key>.ts` (copied from otta-web when it has one, else a stub), the entry in
  `ottabase/packages.ts`, the client key, and the table re-exports for drizzle-kit; every step is skipped when already
  done, `--dry-run` prints the plan. Packages opt in with an `ottabase` descriptor
  (`{ key, factory, export?, manifestImport?, tables? }`) in their package.json; the built-in packages carry one.
- `apps/otta-worker` and `otta new worker`: the second app shape. One Cloudflare Worker, server-rendered HTML and an
  API, no SPA and no asset build, on the same `ottabase/packages.ts` contract: `mountPackages`, the DB-driven scheduler
  over manifest cron handlers (schedules seeded on init and on the first tick), the queue consumer, the event bus,
  `POST /api/admin/init` to create every table, `/api/admin/health`, and an operator bearer token (`ADMIN_TOKEN`)
  standing in for sessions until `@ottabase/auth` is added. Ships with `core` and `vault` listed; `otta add` targets it
  like any other app. ~340 KiB bundled.
- otta-web: `GET /api/admin/health` (platform admin) runs every package's required-env check and health probe;
  `ensurePackageSchedules` seeds a `scheduled_tasks` row for every cron contribution that declares a `schedule`.

### Security (Unreleased)

- **An alert for an unhandled error names the route and holds no value of a query.** The alert carried the whole path of
  the request and the first lines of the stack. A path can hold a secret or an id, and the stack of a failed query
  begins with the values that were sent to the database. Every part of the path that is not a plain word of the route
  now reads `*`, and only the lines of the stack that name a place are kept. Alerts stored before this keep their old
  text until they are pruned: if a webhook address with a secret in its path may have failed, replace that secret.
- **A filter on a field the table does not have is refused.** The generic CRUD route used to leave such a filter out,
  which answered with more rows than were asked for; it now answers 400 `INVALID_QUERY`. So do a misspelled operator, a
  `where` that is not an object and a `field` without a `value`. In code, `where` throws `UnknownFieldError` or
  `InvalidFilterError`. Check your own filters for misspelled fields.
- **A person's own export holds only what the app lists.** `GET /api/vault/export/me` gave every column of every table
  with a `user_id` column, or `organization_id` for whoever manages one: also columns the app's own pages keep back. The
  app now lists the tables and columns (`exportTables` on `createVaultPackage`), and nothing else is exported. A
  person's rows are kept to the organization they are in now. otta-web lists posts, comments, files, to-dos and a few
  more in `ottabase/packages/vault.ts`. **Upgrading:** without a list the route answers 404 `EXPORT_NOT_CONFIGURED`; add
  your own tables to the list. The operator's export is unchanged.
- **Comments follow the post they are on.** The comments of a draft, scheduled or archived post answer 404, and those of
  a password-protected post 403 `POST_LOCKED` (404 for one comment by its id) until `X-Post-Unlock` proves it was
  opened. The author, a comment moderator and a post manager of the organization still reach them, and everyone reaches
  a comment of their own by its id. The blog page sends the proof; `QueryOptions` of the OttaORM client takes `headers`
  for it.
- **The Amazon SES webhook needs its secret.** Without `EMAIL_SES_WEBHOOK_SECRET` it answers 503 instead of accepting
  events from anyone, a `verify` hook no longer replaces the secret, and a subscription is confirmed only at Amazon's
  own SNS addresses. **If you use SES, set the secret before you deploy, and point the SNS subscription at
  `/api/email/hooks/ses/<secret>`:** events sent to the address without it are refused, and bounces with them.
- **Disconnecting an app takes back its unused codes too.** A sign-in the app had not finished yet can no longer be
  completed afterwards, also when both happen at the same moment. A registered client whose row is deleted can no longer
  exchange a code or refresh a token.
- **A new password disconnects apps.** A password reset now also disconnects every connected app and revokes the
  person's own API keys; a password change disconnects the apps and keeps the keys. An organization's keys stay. A
  session from before the new password can no longer create a key or connect an app, also while the sign-out is still
  reaching every location, and a request that was under way during a reset can no longer put an old password back. When
  any of it fails, the answer says what is still open (`REVOCATION_FAILED`). New: `revokeAllForUser` on the OAuth server
  and on `createApiKeys`.
- **A new password stops an old session from adding a way to sign in.** A passkey, an authenticator app or new recovery
  codes asked for on a session from before a password reset or change are refused, and a sign-in waiting for its second
  factor cannot be finished, also while the sign-out is still reaching every location. A sign-in with the old password
  that was being checked at that moment gets no session. Passkeys and authenticator apps from before a reset keep
  working, and the owner now gets an email that lists them. An app with its own password routes calls the new
  `markAccessEnded(userId, env)` before `revokeAllUserSessions`.
- **An ended session changes nothing, at once and everywhere.** Ending a session takes about a minute to reach every
  location. `revokeSession`, `revokeOtherUserSessions`, `revokeAllUserSessions` and `purgeUserSessions` now also write a
  mark to D1, and `getSession` asks it for every request that changes something (any method but GET, HEAD and OPTIONS).
  After a new password, a sign-out, "sign out my other sessions" or a session ended from the sessions page, that session
  finds itself signed out on such a request at every location. For that minute it can still read. The cost is one D1
  read for a request that changes something, of two rows at most; reads stay on KV alone. When D1 cannot answer, the
  request gets 503 and the person stays signed in. The factor routes answer an ended session with 401 now, not 403
  `REAUTH_REQUIRED`. `markAccessEnded` stays for a step that revokes more than sessions.
- **"Sign out my other sessions" ends every other session.** It ended the sessions the list knew of, and KV lists up to
  a minute late: one opened just before went on until it expired. The marker it writes now names the one session it
  spares, so every other one is over, and so is a sign-in that had not finished on another device.
- **A request held open does not outlive its session.** A request that changes something was judged when a handler asked
  for its session, and written when its body arrived, which the sender could put off until after a new password. The web
  app now waits for the body first (`request = await requestBodyArrived(request, env)` from `@ottabase/auth/backend`,
  before the router). An app with a router of its own calls it the same way. A body past 8 MB, an upload, goes on as it
  comes and breaks off at its end when the session was ended meanwhile.
- **The mail after a password reset names more of what the reset leaves in place.** Besides passkeys and the
  authenticator app, it now lists every invitation the account sent that is still open, the people it added in the last
  30 days, and the organization keys made from it that still work: twenty of each at most, and how many more. Nothing is
  removed: most resets are a forgotten password. A list that cannot be read is said to be missing, and the others are
  still sent. The key routes now record who asked for an organization key (`createdBy`), and
  `apiKeys.listOrganizationKeysMadeBy(env, { appId, userId })` returns the ones that still work. Keys made before this
  have no maker and are not listed.
- **The storage quota counts image variants**, not only originals, and a variant that is no smaller than its original or
  no longer fits the quota is not kept. Owners close to their quota may find they are over it: existing files stay, new
  uploads are refused.
- **The storage quota holds for uploads sent at the same moment, and counts the private copy of a restored file.** Each
  upload read the used bytes before any of the others had a record, so several could pass together. The record is now
  written only while the file still fits, in one statement: of two that do not both fit, one is kept and the other
  answers 413, and an image that no longer fits whole is kept without its largest copies. A file that was quarantined
  and restored keeps its copies in the private bucket, and the quota now counts them (`media.private_copy`).
  **Upgrading: run init straight after the deploy** (`POST /api/ottaorm/init`): until the column is there the media
  library cannot read its records. A `FileStore` of your own may add `insertWithin(record, limit)`; without it the
  service writes the record, looks again and takes it back. Its `update` now also gets `privateCopy`.
- **A column the API hides cannot be asked about either.** A field in a model's `hidden`, or a password field, could
  still be filtered, looked up, sorted and checked for uniqueness through `/api/ottaorm/<model>` and the admin data
  screens, and whether a row matched said as much as reading the value. A filter, a lookup or a uniqueness check on one
  is now refused with 400 `INVALID_QUERY`, like a field that does not exist, and a sort on one gives the usual order.
  The uniqueness check for a post's slug still answers for the whole workspace, and for any other field only among the
  caller's own posts. The public list of posts sorts on `publishedAt`, `createdAt`, `updatedAt`, `title`, `viewCount`
  and `seriesOrder` only. Your own code filters on hidden columns as before.
- **The text of a protected post is not searched in its translations.** A search of the public list of posts in another
  language looked in the translated text of every post, also one behind a password. A protected post is now found by
  what a list shows of it (title, slug, excerpt), as it is in its own language.
- **The version history of a post is for whoever may read the post.** `post_versions` was limited to the organization
  and the app, so a writer could list, read, change and delete the saved versions of a colleague's draft. A version now
  follows its post: someone who does not manage every post reaches the versions of their own posts only.
- **A new password on a post ends the unlocks made with the old one.** A reader who had opened a password-protected post
  could go on reading and writing its comments for up to two hours after the author changed the password. The unlock
  token is now signed with the post's stored password hash, so it stops working the moment the password changes, and
  readers type the new one. `signUnlockToken` and `verifyUnlockToken` take a `passwordHash`. Tokens from before this
  stop working once.
- **The audit log shows a member only their own rows in an organization they do not run.** `GET /api/audit/logs` gave a
  caller who passed the admin guard every row of every organization they were an active member of, whatever their role
  there, and everyone passes that guard as the owner of their own workspace. So a plain member of an organization could
  read all of its audit rows: who did what, with email, IP address and user agent. Full rows now need an owner or admin
  membership of that organization; a plain member gets only the rows they made themselves, as a caller who is no admin
  anywhere already did.
- **Only the author and moderators can see a pending or hidden comment.** Reading one was already blocked, but reacting
  to one still returned its text. Now everyone else gets "Comment not found", whether they read it, react to it or edit
  it, and they cannot reply to it. Comments accept only the six reactions in `DEFAULT_REACTIONS`, and a deleted comment
  accepts none.
- **Forms anyone can send no longer use up the KV writes that sign-ins need.** Sessions live in KV, and Workers Free
  allows 1,000 writes a day. The one-minute pause between mails to one address (password reset, verification resend,
  magic link) took a write each time, also for an address without an account. It is now a row in `verification_tokens`.
  The rate limiter that stands in when `OBCF_RATE_LIMITER` is not bound no longer writes for a request it refuses. Every
  sign-in and sign-up still takes one write, so on Workers Free the limit can still be reached: the `@ottabase/auth`
  README says what helps.
- **Signing out always clears the cookie.** When KV could not store the sign-out, the page showed the person signed out,
  but the cookie stayed and a reload signed them in again. Now the cookie is cleared, the answer has `revoked: false`,
  and `auth_sign_out_revoke_failed` is logged. The same holds for ending the current session on the sessions page, and
  for a sign-out over the rate limit.
- **A sign-in that KV cannot store says so.** It answered a bare 500. It is now a 503 `SIGN_IN_UNAVAILABLE` with a
  message on the login page, and OAuth and magic links return there with the notice `auth.sign-in-unavailable`. A
  sign-up says the account was created and to sign in later, and a password change says the password was changed. When a
  reset or a change cannot sign out the other devices, the page now says that too. An app that calls `completeSignIn` or
  `createSessionCookieForUser` itself can catch `SignInUnavailableError`.
- **A session is not served from its old snapshot when the re-read after a change fails.** After a role, factor or
  two-factor policy change, each live session re-reads its snapshot on its next request. When that read failed (a
  database fault, or a policy hook that threw), or a failed read of the person's organization or roles was taken for
  "none", the session went on with the snapshot it had, which could still carry a revoked role or miss a new two-factor
  requirement. Such a request is now refused with the new refusal `unavailable`: the web template answers it 503
  `SECURITY_CONTEXT_UNAVAILABLE`, and so does `/api/auth/session`, so the person is not signed out and the next request
  tries again. An app that turns refusals into 401s itself should answer `unavailable` with a 503. `Role.getPermissions`
  now always returns a list of strings, so a role stored with something else in its permissions grants nothing rather
  than failing every refresh of its holders.
- **An organization's two-factor policy holds for routes that name the organization.** The policy was asked only about
  the organization a session is active in. An owner or admin of an organization that requires two-factor, with none set
  up, could switch to their own workspace and still rename or delete that organization through
  `/api/ottaorm/organizations`, read its audit rows, list, invite, change and remove its members, and (in org mode) run
  its blog Studio. Those places now ask the policy about the organization they act on (`secondFactorHeldBack`,
  `organizationsHoldingBack` in the web template's `auth-utils`), with the sign-in method of the session on the request,
  so a policy that exempts a way of signing in exempts it here too. The model API, the member routes and the Studio
  answer 403 `SECOND_FACTOR_REQUIRED`; the audit log treats such an organization as one the caller is not in. The blog
  preview mint lets an author mint a link for their own post without a manage grant, so the same policy is applied there
  by a new `organizationHoldsCallerBack` hook on `createBlogHandlers` (the web template wires it to
  `previewMintHeldBack`, which a platform administrator passes): a preview link for a post in such an organization is
  not minted. An app that mounts the blog router applies this to own-post previews only once it wires that hook; left
  unwired, the author fast-path mints as before. A failed policy lookup is a 503 on the model API, the member routes and
  the audit log; the preview mint and the blog's manage check refuse instead (404) and log it. Not changed: a platform
  administrator still edits any organization through the model API without that organization's policy being asked.
- **A change made while a session is being created applies to it.** A new session took its roles and two-factor state
  from one read and its version stamp from a later one, and a sign-in passed on the two-factor flag it had read when the
  code was checked. A role change, a two-factor reset or an organization's new policy that landed in between was stamped
  as already applied, so the session went on without it until the next change or its expiry. The stamp is now read
  before what it covers, and the two-factor flag is read fresh when the session is made: `completeSignIn` and
  `createSessionForUser` no longer take a `twoFactorEnabled` option.
- **The admin data hub writes app-wide data only for a platform administrator.** A hub model marked `scope: 'org'` let
  any organization admin write it, and the hub runs none of the model API's own guards. That is right while the model's
  row rules keep each organization to its own rows. The blog's tags, categories and series are one list for the whole
  app in platform mode, so any sign-up, an admin of their own workspace, could rename or delete them through
  `/api/admin/crudhub`. A write or an action on an `org` model whose rows are not kept apart by organization (an
  app-wide or public policy, a custom one that filters nothing, or none) now needs a platform administrator, for a
  signed-in admin and for a token's hub action alike; reads are unchanged. The model API's own write path for the blog's
  vocabulary is the entry on the blog's shared vocabulary; ship the two together.
- **A recovery code goes back only into the set it came from.** A recovery code spent on a sign-in that then failed was
  put back without checking whether the person had regenerated their codes in the meantime, so a code they had replaced
  to cancel it could come back and work again. Each set of codes now has an id, kept beside them in
  `verification_tokens` and written with them in one batch (`VerificationToken.replaceMarkedSet`), and a spent code is
  put back only while its set is still the current one, checked and inserted in one statement
  (`VerificationToken.insertIfMarked`). A code spent while two-factor was reset or turned off stays spent too.
- **In platform mode only a platform administrator publishes to the blog.** In platform mode the blog is one public
  surface for the whole app, but a sign-up who owned a workspace and held `posts:publish` there could set a post to
  `published` or `scheduled`, and the public blog list (which applies no organization filter in platform mode) then
  showed that post to everyone. Putting a post at a live status now requires a platform administrator whenever the blog
  is in platform mode: `posts:publish` inside an organization is no longer enough there. In org mode each organization
  runs its own blog, so `posts:publish` (or platform admin) stays enough, unchanged. The generic CRUD posts gate in
  `ottaorm-crud.ts` and every editorial, translation and import path in `@ottabase/ottablog` now share one rule,
  `mayPublishInMode`; an import by a caller who may not publish lands its live rows as drafts with a warning. Saving a
  draft, and editing a post that stays a draft, are unchanged. Who else this affects in platform mode: anyone whose
  publishing came from an organization role, the built-in `editor` included, and the owners and admins of the operator's
  own organization. They can write drafts but not publish, nor edit or unpublish a post that is already live; only a
  system-scoped platform grant publishes. Posts a non-administrator put live or scheduled before this change stay as
  they are (a scheduled one still goes live when due), so move those back to draft if your blog had sign-ups publishing.
- **The verify-email resend and the password reset request answer alike for every address.** The resend answered
  `alreadyVerified` for a verified account, and with no mail provider both routes answered 500 for an account but `sent`
  for an unknown address, so either could be asked which addresses hold an account. Both now check for a mail provider
  before they look the address up, so with none every valid address gets the 500, and a verified account gets the same
  `sent` as any other. The one-minute cooldown now starts for every address too, not only one that was mailed, so a
  repeat takes the same short path whatever the address.
- **Password guesses are capped per account.** A per-IP limit does not stop guesses spread over many addresses, so the
  credentials callback in `@ottabase/auth` now counts wrong passwords per normalized email: after ten in fifteen minutes
  the next try answers 429 `TOO_MANY_ATTEMPTS` before the password is looked at, a custom `authorize` included. Counted
  (hashed) whether or not an account has the address, so a refusal says nothing about who exists; refused tries are not
  counted, so the wait is not pushed back; the right password clears the count. Separate from the second-factor limits.
  New in `@ottabase/auth/backend`: `passwordAttemptRefused(who, scope)` and `clearPasswordAttempts(who, scope)`.
  otta-web counts its password change per user (scope `change`) and clears the sign-in count after a password reset. The
  trade-off of any per-account cap: someone who keeps guessing can keep password sign-in locked for that address;
  passkeys, magic links and OAuth are never counted.
- **A password reset or change ends a sign-in that was waiting for its second factor.** `revokeAllUserSessions` ended
  every session but not a sign-in that had passed the password step and was still on the two-factor screen: for up to
  ten minutes it could be completed with a code, a recovery code or a passkey, and gave a fresh session made with the
  old password. The pending sign-in now carries its creation time in milliseconds and is held to the same revoke-all
  marker as a session, read before any code is tried, so a refused recovery code is not spent. One that cannot be
  checked (no creation time, no KV, a failed read) is refused, so a sign-in waiting on the two-factor screen during an
  upgrade starts again.
- **Email templates escape values in a Worker too.** Handlebars cannot compile in a Worker (code generated from strings
  is refused), so every template fell back to a regex interpolator that escaped nothing: a `{{name}}` holding an
  organization's or a person's name reached the HTML as markup. The new template syntax (Changed, below) escapes
  `{{name}}` everywhere and never reads a value as template.
- **The docs server's `search_docs` tool cannot run up AI Search queries without bound.** `/mcp` has no per-address
  limit, on purpose, and the reason given was that every tool is an in-memory lookup. `search_docs` is not: it asks AI
  Search first, which is metered, and one request can carry a batch of 100 calls. Those queries now draw on one shared
  allowance, a new rate limit binding `MCP_SEARCH_LIMIT` (10 a minute, one key for every caller, counted per tool call).
  Past it the tool answers from the keyword index, and so it does where the binding is missing: `/mcp` reaches AI Search
  only when the allowance is bound. Like every Worker rate limit this one counts per Cloudflare location, so it bounds
  the rate at each location rather than setting one global ceiling; a hard cap would need a counter the Worker does not
  have yet. Takes effect when the docs server is next deployed.
- **The HTML sanitizers never ran DOMPurify.** `sanitizeInlineHtml`, `sanitizeBlockHtml` and `sanitizeSvgHtml`
  (`@ottabase/utils/sanitize`) accepted a DOMPurify instance only when it was an object, and a real instance is a
  function, so every runtime fell through to the regex fallback, which let `<img/src="x"/onerror="…">` through. The
  check now accepts the instance, so a browser (and Node with jsdom) really sanitizes with DOMPurify; the fallback a
  Worker uses also strips a handler or a script address that follows a slash or a quote, a closing tag written
  `</script >`, and what is left of script, style, iframe, object, embed, link, meta, base and form tags, closed or not.
  `sanitizeHtmlWithoutDom` exposes that pass so it can be tested where a DOM exists.
- **`requireEmailVerified` and `disableCredentials` in `ottabase.config.ts` now take effect.** The web template read
  both rules from the env vars only, so an app that set `features.authBehavior.requireEmailVerified: true` or
  `disableCredentials: true` in its config file still signed unverified accounts in and still accepted passwords.
  Sign-in, registration and the login page now ask `getAuthOptions`, which reads the resolved config: the env var where
  it is set, else the file. An env var wins over the file, `false` included, and `.env.example` now leaves the two empty
  (an empty value counts as unset) instead of setting them `false`: an `.env.local` made from the older template still
  sets `false`, so empty those two lines before relying on the file. The login page read `yes` as well as `true` and `1`
  for `AUTH_DISABLE_CREDENTIALS` while the routes read only `true` or `1`, so `yes` hid the password form yet still let
  a password through; the routes now follow the same check the form does. Every boolean env var in `@ottabase/config`
  now reads `true`/`1`/`yes`/`on` as on and `false`/`0`/`no`/`off` as off, and ignores anything else so the file
  decides; before, every value but `true` and `1` read as off, so a typo such as `AUTH_REQUIRE_EMAIL_VERIFIED=yes`
  quietly turned off a `true` set in the file. Not changed: the session length still comes from `AUTH_SESSION_MAX_AGE`
  only.
- **User HTML could carry a working form.** `sanitizeBlockHtml` kept DOMPurify's html profile whole, forms included, so
  a post could hold a button that POSTs to the app's own routes with the visitor's cookies (a same-origin request that
  passes every origin check). Forms, form fields, buttons and the `action`, `formaction` and `form` attributes are now
  dropped in the browser and in the Worker pass alike.
- **Any sign-up could rewrite the blog's shared vocabulary and tag other organizations' posts.** In platform mode (the
  default) tags, categories and series are one list for the whole app, and writes through `/api/ottaorm` asked only for
  `org:admin` or `taxonomy:manage`. Every sign-up owns a workspace and holds `org:admin` there, so a new account could
  rename or delete any tag, add categories and series, and add or remove links on posts it could not otherwise touch.
  Now a vocabulary that is not tenant-scoped is changed only by a platform administrator, and a link is added or removed
  only on a post the caller's own posts rules let them manage, with a term they can see; links are never edited in
  place, and a link left behind by a deleted post is cleared only by a platform administrator. `POST /api/blog/import`
  follows the same rule: it links terms that exist and adds new ones to a shared vocabulary only for a platform
  administrator, with a note about the rest. The Tags, Categories and Series pages and the editor's "new tag" field no
  longer offer those controls to anyone else. **Behaviour change:** in platform mode a workspace owner can still tag
  their own posts with existing terms, but can no longer create, rename or delete terms. A platform administrator is
  held to the same post rule: acting in a workspace they tag that workspace's posts, and with no active organization the
  platform's own. Org mode is unchanged: each organization's administrators manage their own vocabulary. This entry
  covers `/api/ottaorm` and the import; the admin data hub (`/api/admin/crudhub`) writes the same rows, and is closed by
  the entry that limits its app-wide writes to a platform administrator. Ship the two together.
- **The Worker's sanitizer pass could run for minutes.** Its script and style patterns were cubic on tags never closed:
  40 KB of `<script>` took 20 seconds, and anyone who can send mail to an app reaches it. Whole elements are now cut in
  one forward scan. A cut leaves a space, so `<scr<iframe>ipt>` can no longer join into a script tag; SVG `<animate>`
  and `<set>` (which can write a `javascript:` link) are dropped. Every start tag is now read the way a browser reads it
  and written back in one plain form (`<name attr="value">`, handlers and `srcdoc` left out, link values through
  `sanitizeUrl`, every value re-quoted and escaped), so a stray quote can no longer hide a handler
  (`<img x' y='>' onerror=…>`) and a link value can no longer break out of its quotes; prose such as "set online=yes" is
  left alone. The inline mode (`sanitizeInlineHtml` in a Worker) puts a space where it drops a tag and treats a tag name
  holding `<` as text, so text around a dropped tag can no longer join into a live one (`<img<x> src=x onerror=…>`), and
  it no longer rescans text full of unclosed `</a ` (92 seconds on 200 KB) or escapes a link's `&amp;` twice. Such a tag
  name is escaped whole and the scan goes on after it: going on from its next character rescanned the rest from every
  `<` (`<b<b<b…`, a minute on 200 KB). `sanitizeUrl` reads the scheme before it parses, which is what kept a mail of
  thousands of links cheap, and refuses a path whose first `/` is followed by `&`, since in an attribute
  `/&#47;evil.com` decodes to the protocol-relative `//evil.com`.
- **Page header actions wrap on a phone.** `PageHeader`'s action buttons could not wrap, so two of them pushed a page 35
  px wider than a 390 px screen.
- **A display name could add a recipient.** The Resend, SES and SMTP mailers built `Name <email>` without quoting, so a
  name holding a comma broke the address list and a name such as `x <victim@example.com>, y` added one. One
  `formatAddress` (`packages/email/src/address.ts`) now quotes a name that needs it and drops line breaks, and throws on
  an email half that is not one mailbox (`a@b.com>, evil@c.com`).
- **A forged `Authentication-Results` header could replace the real one.** The inbound mail parser kept the last
  occurrence of a repeated header; the receiving server writes the first. It keeps the first now, and a parsed mail
  gains `edgeHeaders`: the headers above the topmost `Received` line, which only the receiving server can have written.
  Read an authentication verdict from there: `passesDmarc(edgeHeaders, authservId, from)` in `@ottabase/postmaster` does
  it.
- **The OG preview page is sandboxed.** `GET /api/og/preview` serves a template on the app's own origin, and a template
  can come from an editor: it now answers with `content-security-policy: sandbox allow-same-origin` (no script runs; the
  page's own fonts and images still load).
- **Log redaction could cost seconds of CPU.** The URL-credentials pattern in `redactErrorForLog` rescanned a long run
  without whitespace from every word boundary. Its scheme is bounded, the text read is bounded well past what is shown,
  and a private key whose END marker was cut off is redacted from its BEGIN.
- **Log redaction missed common credentials.** `redactErrorForLog` now also redacts an `Authorization` value of any
  scheme, every cookie of a `Cookie` line, names such as `access_token`, `clientSecret` and `aws_secret_access_key`,
  secrets inside a JSON string (`\"password\":\"…\"`) or after `=>`, a URL password with an empty user or an `@` in it,
  a value given as a list (quoted or not), every scheme other than Basic and Bearer to the end of its line (Digest, AWS
  signatures), `key` and `client_secret` in a query string, a secret holding a quote inside a JSON string nested in
  another, the value of `secret: aws_secret_access_key = …` (the second name, not the first), and tokens recognisable by
  shape (JWT, AWS key id, Google API key, Stripe, GitHub, Slack, Anthropic, OpenAI, `whsec_`, npm, GitLab, a Telegram
  bot token in its `/bot` path, a Slack webhook path). Words that only contain a keyword (`design`, `tokenizer`,
  `sessionStorage`) are left readable, and so is a name followed by no secret: punctuation (`Unexpected token: <`,
  `password: ***`), one of a few ordinary words (`password: Required`, `secrets: permission denied`) or a count of
  tokens (`max_tokens: 4096`). A value padded after its separator (an aligned config dump) is still found, and a
  symbol-only value is still redacted.

### Changed (Unreleased)

- **`@ottabase/email` templates have a small syntax of their own; Handlebars is gone.** `{{name}}` and `{{user.name}}`
  are HTML-escaped, `{{{name}}}` goes in as it is (only for HTML your own code built), and
  `{{#if name}}…{{else}}…{{/if}}` nests, with `''`, `0`, `false`, a missing value and `[]` false. Values are written out
  once and never read as template again; lookups read own properties only. Anything else throws, so a template never
  mails its own source. The subject and a template's `text` part read values as typed; the plain-text part decodes
  entities once. In the `default` template `variables.header` is text and `variables.body` and `variables.footer` are
  HTML. The `handlebars` dependency is removed. **Breaking, for an app repo:** a template using `{{#each}}`,
  `{{#unless}}`, helpers, partials or `{{! }}` comments now throws; a custom template whose `footer` is `{{footer}}` and
  receives HTML should say `{{{footer}}}`; and `subject` and `content` are template source, so anything a person typed
  belongs in `variables`. Sign-in links, the org invite and otta-web's mails already do.
- **The queued `send-email` job writes what it was given.** A `body` with no `template` is sent as the HTML it is;
  anything else goes through a template (`default` when none is named or the name is not registered, with a warning),
  with the job's `body` in place of the template's own and `subject` and `body` sent as typed, braces included. The
  app's own templates are registered in the queue's isolate. A job with nothing to write throws instead of mailing an
  empty message, and a `queue:send-email` cron task with nothing to write fails its run (in the cron admin) instead of
  queueing a job that retries into the dead-letter queue (`assertEmailJobHasContent`).
- **CI also runs on pushes to `main`**, so what lands there is checked even when it came without a PR; a run on `main`
  is left to finish rather than cancelled by the next push. The job timeout is 30 minutes, room for a run with nothing
  cached.
- **Sign-in links go through the app's transactional mail provider.** `@ottabase/auth` kept a provider list of its own
  (the dev trap, SMTP, Resend), so an app on SES got no magic links. `resolveMagicLinkSender(env)` now sends through
  `resolveMailer` from `@ottabase/email`, and `isEmailProviderConfigured(env)` asks the same rule, so Cloudflare Email
  Service and SES work too. Removed: `createResendMagicLinkSender`, `createNodemailerMagicLinkSender`,
  `createDevEmailTrapMagicLinkSender`. `ProviderEnv` extends `EmailEnv`. SMTP no longer needs `EMAIL_FROM` set to count
  as configured. A new `mailer` auth option lets the app pass its own resolver; otta-web passes `resolveAppMailer`, so
  under `DEMO_MODE` a sign-in link to an address with no account is held like any other mail to a stranger.
- **SMTP is the last provider tried.** The auto order is now Cloudflare, SES, Resend, SMTP: SMTP needs Node, so a Worker
  with both SMTP and an HTTP provider configured uses the HTTP one.
- **`resolveAppMailer` takes options, not a provider name.** `resolveAppMailer(env, { stream?, provider? })` replaces
  `resolveAppMailer(env, 'auto' | provider)`. `GET /api/email/providers` answers `{ providers, streams }`, and
  `POST /api/email/test` takes a `stream` and reports the provider's reason on a failed send.
- **`createCloudflareMailer` takes the binding.** It was a pass-through for a `send` function you wrote; it now takes
  `{ binding }` and maps the message itself (named addresses, `replyTo`, the header allowlist). The MailChannels mailer
  (`createMailChannelsMailer`) is removed: it sent no credentials.

- **Saved browser settings are JSON.** Every localStorage key otta-web keeps goes through `useLocalStorage` or
  `setStorageValue`; an unparsable value reads as the default. The referral code and its time are one key,
  `ottabase.referral` = `{ code, storedAt }`. otta-web's own `useLocalStorage` hook is gone.
- **`@ottabase/ui` is an optional peer of ottamenu, ui-datatable, docs and legal**, needed only by their rendered
  entries; ottaselect, ottarenderer and ui-code-highlight depend on it.
- **A button sizes its icon.** `Button` (`@ottabase/ui`) gives an icon without a size class of its own 16px, as Badge,
  Tabs and Dropdown already did; a bare Lucide icon used to render at its own 24px. An icon with a `size-*` or `h-*`
  class keeps it.
- **The admin sidebar leads with the daily work.** Two new groups, **Customers** (filled by packages: billing, support,
  privacy requests) and **Observe** (System Readiness, Alerts, and the monitoring packages), ahead of Content, Growth,
  Infrastructure, Access, Security and Appearance. System Readiness and Alerts moved from Infrastructure; their URLs did
  not change. A package places a page with `"group": "customers"` or `"observe"` in its descriptor. A page naming a
  group the nav does not have is reported and listed under Infrastructure; it used to throw as the module loaded and
  take the whole admin down.
- **Resend tags carry a value.** Resend refuses a tag without a `value` and any character outside letters, digits, `_`
  and `-`. A tag `kind:id` is sent as name `kind`, value `id`; a bare tag as a flag (`value: "true"`).
- **Operator alert mail says it is automatic** (`Auto-Submitted: auto-generated`), so an inbox that turns mail into
  tickets drops it instead of answering.
- **The repository moved to `ottabase/ottabase`.** It was `thinkdj/ottabase`. GitHub redirects the old address for the
  web, `git clone`, `git pull` and the API, so existing clones keep working; to point one at the new home, run
  `git remote set-url origin https://github.com/ottabase/ottabase.git`. Package `repository`, `bugs` and `homepage`
  fields, the docs and the docs connector's source links follow it.
- **/admin shows one line of system readiness.** The missing required keys and failing checks by name (the first few),
  or "All systems ready", with a link to the full table, which is a page of its own now
  (`/admin/infrastructure/readiness`, the Infrastructure nav's System Readiness, where the raw `/api/health` link was).
- **`cloudflare-config.json` is the app's whole deploy manifest, read strictly.** Every app Cloudflare deploys has one;
  an unknown key or a wrong value stops the deploy and names itself, and the schema (`additionalProperties: false`) and
  the CLI's defaults are held together by a test, as is every app in the repository. Gone: `workerName` (wrangler's
  `name` is the Worker name), `outputDirectory`, `assetsDirectory`, `customBuildSteps`, and the `react`/`remix` app
  types. The default `healthCheckPath` is `/api/health` (otta-web's too). `deployable` alone decides what CI ships: the
  `APPS_TO_DEPLOY` secret is gone, otta-cache and the otta-worker template ship `false`, and `otta new` turns a
  template's `false` into `true` for the app it makes. `CF_WORKER_SUBDOMAIN` is gone too: the URL comes from wrangler's
  output (or the env's custom domain route). **Breaking, for an app repo:** remove those four keys from every
  `apps/*/cloudflare-config.json` (`otta deploy` names any left, and what replaced it); give every app it deploys a
  manifest; set `"deployable": false` on any app `APPS_TO_DEPLOY` used to leave out, or CI deploys it now; and delete
  the `APPS_TO_DEPLOY` and `CF_WORKER_SUBDOMAIN` secrets.
- **Version URLs (formerly Preview URLs) are off by default.** Every app's `wrangler.jsonc` sets `"preview_urls": false`
  at the top level (inherited by each env block). Left unset, they followed `workers.dev`, so every uploaded version of
  an app without Durable Objects answered publicly at `<version>-<name>.<subdomain>.workers.dev`, beside the custom
  domain and whatever guards it. PR previews do not use them (each is its own Worker). Set `"preview_urls": true` in an
  env block to have them there; a test holds the templates, and so every app `otta new` makes, to `false`.
- **An app's `deploy` script is `otta deploy`.** `pnpm run deploy` in an app folder runs `pnpm -w otta deploy <app>`;
  the old scripts ran a bare `wrangler deploy` on the template config, placeholders unfilled. The docs said
  `pnpm deploy`, which is pnpm's own command (it copies a package to a folder) and never ran the script: they say
  `pnpm otta deploy <app>` now. The placeholder comments and guides say what is true for every deployer: the placeholder
  names a value that `otta deploy` fills in (from `cf:setup` in a terminal, from a Workers Builds build variable or a
  GitHub secret in CI), and `cf:setup` prints its ids for both.
- **GitHub's `deploy.yml` is manual** (a commented `push:` turns it back on). Cloudflare Workers Builds is the
  recommended automatic deployer, and a Worker should have one. `deploy.yml` and `pr-preview.yml` are a plan job, the
  shared package build and one `otta deploy` per app; `.github/scripts/substitute-wrangler-secrets.py` and
  `discover-deployable-apps.mjs` are deleted. `--skip-build` builds nothing (the packages neither); `--build-only` and
  `--preview` need `--ci`. `.github/DEPLOYMENT.md` is the reference for all of it.
- **Previews from manual runs are one per branch, and go with it.** A manual `pr-preview.yml` run without a PR number
  names its preview `br-<branch>-<hash>` (each run replaces it; two branches never share one) instead of a new
  `manual-<run>` Worker every time, and deleting the branch removes it, as does a manual run with `cleanup` ticked.
  Cleanup lists the account's Workers first (one API call), so a PR or a branch that never had a preview costs no
  install.
- **Deploys run in GitHub Environments.** `deploy.yml`'s jobs run in `production`, `pr-preview.yml`'s in `preview`, each
  linked to the deployed URL (`otta deploy` writes it to the step's outputs). Limit `production` to `main`, and give
  `preview` required reviewers so a PR's code sees no secret before someone approves it.
- **`otta deploy --plan` gives each app's `appType`**, so the workflows restore the Next.js build cache only for Next.js
  apps.
- **Rate limiters follow one rule when their binding is missing:** closed in production, open (logged) elsewhere. The
  secret-gated throttle (bootstrap, platform-owner promote, migrations) used to let requests through everywhere.
- `/api/ottaorm/init` takes `MIGRATION_SECRET` from a Bearer header or the JSON body only, never `?secret=`, compares it
  in constant time, and throttles failed attempts per IP. The bootstrap secret is compared in constant time too.
- Comments: a post with `allowComments: false` refuses comments in the API (403 `COMMENTS_CLOSED`), not only in the UI;
  an author can delete their comment but only a moderator changes any other status. The comments RLS policy lives in the
  comments package (it allows a null tenant, so platform blogs take comments).
- Landing leads: the per-network limit runs before Turnstile (`LandingLead.overLimit`); `submit` no longer counts.
- **Image fields hold a `FileSource`.** Editor blocks: `advancedImage.image`, `beforeAfter.before`/`after`,
  `imageHotspots.image`, `mediaEmbed.media`, gallery items `media` (with `alt`), `review.image`,
  `testimonial.authorAvatar`/`companyLogo`; the old `url`, `file.url`, `mediaId`, `thumbnailUrl`, `previewUrl`, `width`
  and `height` fields are gone. Blog: `heroImage.image`, `seoMeta.ogImage`, photo journal items `image`, series
  `coverImage.image`, all validated on write. Landing fields drop the `Url` suffix (`image`, `logo`, `avatar`,
  `favicon`, share card `background`/`image`) and `POST /api/landing/share-image` answers `{ file }`. Menu items store
  `image` as JSON, validated by the brand menus API and shown as the thumb rendition. Blog exports write each stored
  file as its original's absolute URL.
- **Variants are made only when narrower than the original**, and only when its width is known: a 500px upload costs one
  transformation (thumb), a 160px one none.
- The media library lightbox shows the original or the rendition that fits the screen, no longer the 640px card.
- `configureOttaORM` no longer takes `filesPublicUrl`; `User.imageUrl` builds on `configureMedia`'s base. `variantKey`,
  `fileIdFromKey`, `FILE_VARIANT_WIDTHS` and `DEFAULT_PUBLIC_FILES_URL` moved from `@ottabase/ottaupload/server` to
  `@ottabase/utils/media`. The app's menu admin uses `@ottabase/ottamenu`'s menu types instead of its own copy.

- **Every due cron task runs in its own invocation.** With `OBCF_QUEUE` bound, the minute tick enqueues one `cron:run`
  message per due task, so each job has a whole invocation's D1 query budget, CPU and wall time; without a queue they
  run inline. "Run now" goes the same way (202 `{ queued: true }`), and
  `acquireExecutionLock(id, startedAt, requestedAt)` makes a repeated delivery a no-op. The queue consumer takes one
  message per batch (`max_batch_size: 1`), so jobs never share an invocation again (ADR-7).
- **Media rows are records, not URLs.** `media` drops `provider`, `url`, `thumbnailUrl`, `previewUrl`, `isPublic` and
  `deletedAt` (deletes are real) and gains `purpose`, `audience` and `status`; views compute the URLs. `users.avatarKey`
  holds the uploaded avatar and `users.image` only a provider's picture; `User.imageUrl()` resolves them. Brand logos
  and landing share images go through the files service, belong to the app rather than the uploader, and are deleted
  when replaced. Removed with the old path: `/api/upload`, `/api/upload/file/*`, `/api/cloudflare/images`,
  `/api/medialibrary/:id/purge`, ottaupload's `uploadFileToR2` and the other bucket helpers, and `@ottabase/cf/images`
  (a second image store).
- **Vault backs up to its own bucket** (`OBCF_R2_VAULT`) and snapshots several named buckets (`objects.buckets`).
- `OBCF_IMAGES` is bound in every env: bindings are not inherited, so production had no image variants and no screenshot
  optimisation.
- The landing notification cron is seeded on install, so leads are announced whether or not a lead email is set.
- Postmaster suppressions gain an `(app_id, address)` index for lookups across lists.
- **Notices replace the ad-hoc redirect parameters.** `?verified=1` is `?notice=email-verified`, `?passwordChanged=1` is
  `?notice=password-changed`, and auth failures are `?notice=auth.<code>` (`auth.oauth-signin`,
  `auth.account-provisioning`, …) instead of `?error=<Code>`.
- **Env declarations are described.** `EnvContribution` keys may be `{ key, description, secret, kind }`; a plain name
  means a secret var. `PackageRegistry` gains `envDeclarations()`. Every app and package manifest describes its keys,
  and core declares `AUTH_SECRET` as required.
- **Tables and forms.** The ui-datatable header opens a menu (sort ascending / descending, clear, hide) instead of
  toggling on click; first and last page buttons hide on small screens; `isFetching` and `flashRowIds` are new.
  `ModelForm` gains `onDirtyChange`, `disableUntilDirty`, `submitLabel`, `hideHeader` and `cleanKey`.
- **Post hides `passwordHash` on the class** (`static hidden`), not per instance.

- **Vault and Webhooks are free packages.** Both are plain kernel packages now (`definePackage`), mounted by
  `mountPackages` like any other, with no license and no feature gates. Vault's nightly schedule (on for every install),
  retention, staleness health check and operator tenant export are always on; manual backups are capped by
  `maxManualBackups` (default 10) and spaced by `minBackupIntervalMinutes` (default 10), and each manifest records its
  `trigger`. Webhooks always writes the delivery log, which the seeded `webhooks:prune-deliveries` task trims to
  `deliveryRetentionDays` (default 30) for the app named by its new required `appId` option, and caps a tenant at
  `maxEndpoints` (default 10, 409 `ENDPOINT_LIMIT`). Their demo keypairs and licenses (`DEMO_PRO_LICENSE`,
  `DEMO_LICENSE_*`), the `VAULT_FEATURE_*`, `VAULT_LIMIT_*`, `WEBHOOKS_FEATURE_*`, `WEBHOOKS_LIMIT_*` and free-limit
  constants, Webhooks' `endpointQuota` option and `dispatchWebhookEvent`'s `registry`/`env` inputs are gone. Their React
  hooks go through the app's `OttaQueryProvider` client, so the admin pages need no `PremiumProvider`. otta-web drops
  the `WebhookEndpointQuota` Durable Object and its `OBCF_WEBHOOK_ENDPOINT_QUOTA` binding (Wrangler migration `v3`
  deletes the class). `@ottabase/premium` is unchanged: offline licenses, entitlements, gates and the key admin page
  stay for the add-ons you sell yourself.
- `@ottabase/auth`: a sign-in, magic-link or sign-out request from an origin that isn't allowed now fails with
  `Untrusted origin <origin>: open the app at its configured URL (AUTH_URL)` instead of `Invalid or missing CSRF token`.
  The usual cause is opening the app on another loopback name (`localhost:3003` when `AUTH_URL` is `127.0.0.1:3003`),
  which the old message disguised as a token problem.
- otta-web: `/demo/charts` shows every `@ottabase/charts` component with its code, a picker for which chart to use, and
  loading, empty and export states. The analytics page draws a per-day `BarChart` above its table (quiet days filled
  with zero) and ranks the other groupings as a `BarList`.
- One UI kit: `@ottabase/ui-shadcn` is now `@ottabase/ui` (`packages/ui`), and it absorbs `@ottabase/ui-components`,
  `@ottabase/ui-split-pane` and `@ottabase/ui-base`, which are gone. `ConfirmDialog`, `MessageBox`, `DarkModeToggle` and
  `SplitPane` import from `@ottabase/ui`; `JsonEditor` from its own entry, `@ottabase/ui/json-editor`. `BlogPagination`
  moved to `@ottabase/ottablog/pagination`, `Logo` into otta-web (`src/components/Logo.tsx`), and `HistoryGoBackButton`
  was dropped (only its demo used it). The moved components draw their icons from lucide, like the rest of the kit.
  `ShadcnProviders` is `UIProviders` (`ShadcnThemeProviderProps` is `UIProvidersProps`), the stylesheet is
  `styles/ui.css` (still imported as `@ottabase/ui/styles.css`), and the package ships the shadcn/ui MIT notice in
  `THIRD_PARTY_NOTICES.md`. The demo moved from `/demo/shadcn` to `/demo/ui` and gained the composed components; the
  `ui-components` and `ui-base` demo pages are gone.
- Tailwind CSS v4. `tailwindcss` 4.3, `@tailwindcss/postcss`, `tw-animate-css` (for `tailwindcss-animate`) and
  `tailwind-merge` 3; `autoprefixer`, `postcss-preset-env` and `tailwindcss/nesting` are gone because v4 does that
  itself. There is no `tailwind.config.cjs` and no JavaScript preset: `@ottabase/ui-tailwind/styles/tailwind.base.css`
  maps every token (`@theme inline reference`), each app names the packages Tailwind should scan with `@source` lines in
  its stylesheet, and `@ottabase/ui`'s stylesheet no longer carries Tailwind itself (its zero-specificity rules, the
  focus ring among them, sit in `@layer base` so utilities still win). Renamed: `outline-none` is `outline-hidden`,
  `backdrop-blur-sm` is `backdrop-blur-xs` (and bare `backdrop-blur` is `-sm`), `bg-gradient-to-*` is `bg-linear-to-*`;
  grid templates written with a comma (`grid-cols-[1fr,340px]`) take an underscore. The optional PostCSS plugin
  `@ottabase/ui-tailwind/space-compat.cjs` keeps Tailwind 3's `space-x/space-y` placement, which the layouts were built
  against (v4's differs for inline children, such as a bare label above a field). Where v3 let a responsive `text-*`
  reset `leading-*` and `tracking-*`, v4 keeps them at every breakpoint, as written: headings with `tracking-tight` are
  tight on desktop too (the home hero keeps its old look). 35 screens, light and dark, were compared before and after (a
  new `pages` shot set and `--out` option in ottabase.homepage's screenshot script); about half are pixel-identical and
  the rest differ by a few pixels of spacing, or by the tracking and line height above. Storybook's config moved too but
  could not be built here (it already failed on `react` not resolving from the repo root).
- `ProviderUIBase` and the `ui.preventFOUC` / `ui.preventFOUCInsideIframe` config (`PREVENT_FOUC`,
  `PREVENT_FOUC_INSIDE_IFRAME`) are removed. The wrapper's font stack was already set by the Tailwind preset and
  `ProviderFont`; the base rules Tailwind's reset leaves out (viewport-tall body, isolated app root, wrapping long
  words, hyphenation, smooth anchor scrolling) now live in `@ottabase/ui`'s stylesheet.
- otta-web and Storybook no longer run `postcss-preset-mantine` or `postcss-simple-vars` (no CSS used their mixins), and
  `@ottabase/ui-tailwind` drops its `postcss-preset-mantine` peer. Mantine stays an optional adapter in
  `@ottabase/ui-mantine`.
- The realtime demo is open to every signed-in user, each in a Durable Object of their own (`user:<id>`), with connects
  and broadcasts rate-limited and a broadcast capped at 10 channels and 8 KB. It was platform-admin only.
- Every account gets a workspace on sign-in: otta-web's `onSignIn` provisions one for a GitHub, OAuth or magic-link
  account that belongs to no organization, as credentials sign-up already did. `@ottabase/auth` now refuses the sign-in
  when `onSignIn` throws (`ACCOUNT_PROVISIONING_FAILED`, `?error=AccountProvisioning`) instead of failing with an
  unhandled error.
- The login and register pages hand the return path on when you switch between them, so a visitor sent to sign in from a
  page lands back on it after creating an account.
- **`@ottabase/premium-webhooks` is now `@ottabase/webhooks`** (folder `packages/webhooks`), so the name says what it
  does instead of reading like a paid package. It is still the worked example of `@ottabase/premium`, and nothing else
  changes: package key `webhooks`, tables, routes, `PREMIUM_LICENSE_WEBHOOKS` and the free/licensed split are the same.
  Rename the imports and the tsconfig/vitest aliases, then run `pnpm install`.
- **Packages are installed by listing their manifest in `apps/otta-web/ottabase/packages.ts`**, nothing else. The four
  hand-wired files are gone (`config.migrations.ts`, `config.routes.ts`, `config.premium.ts`,
  `src/ottabase/config/premium.ts`); `db-utils`, the router, the cron and queue registries, the schema collector, the
  admin nav and the client router all read the registry. The app's own tables, routes and jobs are a package too
  (`ottabase/packages/app.ts`), as are core housekeeping (`core.ts`) and Brand Engine persistence.
- `@ottabase/premium`: a Premium Package is a kernel manifest plus licensing (`PremiumPackage extends OttaPackage`,
  `premium: true`). `routes.build(host)` receives the package host (`premiumRegistryOf(host)` for gates);
  `mountPremiumPackages(router, registry, { packages })`; the `collectPremium*` helpers and the registry's
  `tables()/migrations()/models()/policies()/nav()` moved to the kernel registry. `isPremiumPackage` narrows a list.
- `@ottabase/config`: `packages`, `customPackages`, `BuiltInPackageName`, `isPackageEnabled`, `isCustomPackageEnabled`
  and the `OTTABASE_PKG_*` env toggles are removed; a package is installed when it is listed. `OTTABLOG_MODE` and
  `OTTAAI_STRATEGY` env overrides are removed too: both decide migrations and RLS policies, so they are values in
  `ottabase.config.ts` only.
- otta-web: `handleCustomRoutes` is gone (custom routes are app-package routes);
  `getAiConfigSnapshot(env, { installed })` takes the installed flag from the admin route; the shortlink fallback and
  the blog HTML injections are gated by the worker entry (`packages.has(...)`), not inside the libraries; referral
  attribution on sign-up follows `features.referrals.enabled`.

- otta-web: `audit_logs` retention. `AuditLog.pruneOlderThan(days, appId)` (the app's own rows plus unowned rows) and a
  seeded daily scheduled task (`audit:prune`, 03:17 UTC, payload `{"olderThanDays": 90}`) created by `/api/ottaorm/init`
  and the bootstrap seed step, after the default roles; edit or pause it in the Cron admin.
- otta-web: server code reads the app id from `getOttabaseConfig(env).appId` everywhere; the hand-rolled
  `env.APP_ID ?? 'otta-web'` fallbacks in bootstrap, init and registration are gone.
- otta-web: `worker/lib/__tests__/tenant-isolation.test.ts` runs the real `getSecurityContext` into the real RLS engine
  (only D1 stubbed): member scoping, forged `x-org-id`, stale session org, anonymous callers, cross-org writes, and a
  hand-built context without membership.
- otta-web queue DLQ: entries are keyed by job id (`queue:dlq:<jobId>`), so lookup, retry and delete are one KV read
  instead of listing up to 1000 keys. Listings are ordered by `failedAt` per page.
- `@ottabase/ottaorm`: removed the Auth.js adapter leftovers `Session`/`sessions` and `Authenticator`/`authenticators`
  (model, schema, core migration, RLS policy, app registration). No framework code read or wrote them: a session is a
  signed cookie plus a KV registry entry, and there is no passkey support. The tables stay in an existing database; the
  later two-factor `authenticators` table needs the old one gone (see its upgrade note). Also removed core migrations
  `003_create_posts_table` and `005_create_post_tags_table`, which predate `Post` moving to `@ottabase/ottablog` and
  only created stray tables when the blog was disabled.
- **otta-web Worker type-checks are green** (`tsconfig.worker.json`, `tsconfig.worker-test.json`), still without the DOM
  lib. Browser code no longer reaches the Worker program:
    - `@ottabase/auth/config` declares `SocialProvider` itself instead of type-importing it from the button component.
    - `useMediaLightboxUrlSync` moved from the `@ottabase/medialibrary` root to `@ottabase/medialibrary/react`.
    - New `@ottabase/brand-engine/dom` subpath holds `applyBrandTheme`, `injectFont` and `upsertStyleElement`; the root
      keeps the pure CSS builders the edge uses.
    - `drawShareCard` / `wrapLines` (canvas) moved from the `@ottabase/ottalanding` root to
      `@ottabase/ottalanding/react`.
    - Worker tsconfigs use `@cloudflare/workers-types/2023-07-01`, matching the 2024-12-30 compatibility date (the bare
      entrypoint models 2021, where `FormData.get` returned only strings).
    - Plain `crypto` replaces `globalThis.crypto` guards in ottaorm and ottaai (every supported runtime has Web Crypto;
      the unused `NO_WEB_CRYPTO` error code is gone).
    - The premium client/server wiring test gets its own `type-check:wiring-test` target (DOM + Workers types); it
      imports both sides by design. Entry-boundary tests added for medialibrary, brand-engine and ottalanding.
- **Removed backward-compatibility code** (pre-launch: every install starts on the current version):
    - `@ottabase/ottablog`: the old single-category `posts.category_id` column, `Post.byCategory()` and the
      `categoryName`/`categorySlug` enrichment (categories live in `post_category_links`); the one-shot
      `ottablogMigrations` (orphan cleanup, old translation index drop); the `BlogRenderer` type re-export.
      `Post.delete()` is documented as the translation cascade it actually is (auto-init emits no foreign keys).
    - `@ottabase/brand-engine`: the stored `tokensJson` `colors`→`color` fallback, the unused `resolveModeValue`, and
      the `--motion-ease-bouncy` alias (use `--ease-spring`). `@ottabase/brand-engine-react`: the unused `mode` field.
    - `@ottabase/ottalayout`: `contentWidth` `'fixed'`/`'fluid'` (use `'md'`/`'lg'`); built-in themes converted.
    - `@ottabase/utils/user` (use `getInitials` from `@ottabase/utils/string`); `@ottabase/medialibrary/schema` (use
      `mediaTable` from `@ottabase/ottaorm`); the RBAC `tenantId` alias of `organizationId`; per-component type
      re-exports in `@ottabase/forms`; `ShortlinksListResponse`; `JsonEditorDefault`; the ottaai `secretAliasInput`
      fallback.
    - otta-web: the `spacious` email template alias, the no-op `ThemeContext.setTheme`, `ThemeSwitcher` and
      `theme.loader`, the `/admin/appearance/theme-generator` and changelog editor redirect routes, and zero-consumer
      `config.loader` exports. Cloudflare Images reads only `CF_IMAGES_ACCOUNT_ID` / `CF_IMAGES_API_TOKEN` (the
      `CLOUDFLARE_API_TOKEN` fallback is gone).

- **Landing site is now database-backed and edited in the admin.** New built-in package `@ottabase/ottalanding`:
    - Typed landing content in D1: `landing_sites` (one row per app) and `landing_pages` (path, metadata, ordered
      sections).
    - A section catalog: hero, logos, features, testimonials, pricing, FAQ, CTA and text.
    - Three themes (Launch, Editorial, Bold), each a Brand Engine preset plus its own layout. Switching theme never
      touches content.
    - Each section shape is declared once as field descriptors. These derive its TypeScript type, its Zod validation
      (shared by server and browser) and the admin form.

    otta-web:
    - Platform admins edit the site at `/admin/content/landing`: a theme picker with live previews, a pages list, site
      settings, and a page editor with add/reorder/remove sections, field-level errors and a live preview of the draft.
    - Admin API at `/api/landing` (platform admin only). Generic CRUD stays default-denied, with a defensive RLS policy.
    - `/api/ottaorm/init` seeds a starter site.

    `apps/otta-landing` is now a read-only renderer of the same D1:
    - binds `OBCF_D1`, shares otta-web's local wrangler state in dev, and selects content by `APP_ID`
    - server-renders theme tokens on first paint, including a visitor light/dark switch in every theme (choice
      remembered and applied before paint; the admin preview can show either mode)
    - renders a themed 404 and a setup notice before the first migration
    - only production is indexable (`noindex` elsewhere); canonical and Open Graph URLs come from the site's public URL
    - exactly one `<h1>` per page, and hero images take an image description for `alt`

    Stored site settings are read field by field, so one value that no longer fits falls back on its own instead of
    reverting the whole site; the public URL accepts only a full `http(s)://` address. The admin asks before leaving the
    page editor or site settings with unsaved changes. Housekeeping: `cloudflare-env.d.ts` (now declares `IMAGES`), the
    landing app's `app/` and `lib/` are under the server lint rules, and the stale `.env.example`, `.eslintrc.json` and
    Mantine PostCSS plugins are removed.

    The slot/variant configurator, per-visitor localStorage choices, preview routes, legacy components and
    `config/brand.config.ts` are removed. So is the orphaned `packages/homepage-contract` README (that package had no
    source).

- **RBAC: authorization is permission + scope, never role NAME.** Admin gates no longer trust the role names
  `owner`/`admin`/`platform_owner`. A role is now purely a bundle of permissions; every gate asks "does a grant **at the
  required scope** carry the required permission." Two capabilities:
    - **Platform admin** (SaaS control plane) = a **system-scoped** (`organization_id = 'system'`) grant carrying
      `platform:admin` (or `*:*`). Only `platform_owner` has it, via the bootstrap.
    - **Org admin** (own tenant) = an **org-scoped** grant carrying `org:admin`, held by `owner`/`admin`.

    `assertAdmin` now derives `systemAllowed` from `context.systemPermissions` (`platform:admin`) and `orgAllowed` from
    `org:admin`; the old `hasAdminRole` (name match) is deleted. RLS `RLSPolicies.AdminOnly()` now sets
    `requirePlatformAdmin` and the engine checks the scope-aware `SecurityContext.platformAdmin` instead of role names.
    **Why:** every self-registered user receives the RBAC role _named_ `owner` in their personal organization, so
    name-based gates let any signup reach `/admin` (and, on a stale DB, the whole platform). Keying on a system-scoped
    `platform:admin` grant makes the boundary real and immune to role renames or tenant-created role-name collisions.

- **RBAC: role permission sets.** New namespaces `platform:admin`/`platform:*` and `org:admin`/`org:*`. The org-scoped
  `owner`/`admin` roles now carry
  `['*:read', '*:create', '*:update', '*:delete', 'org:admin', 'media:*', 'comments:moderate', 'audit:read']` — full
  CRUD within the org, but **no `*:*`** and **no `brand:*`** (appearance/menus are app-global, hence platform-owned).
  `platform_owner` retains `*:*`.

- **RBAC: self-healing system roles.** `Role.ensureDefaultRoles({ heal: true })` reconciles existing `isSystem` role
  rows to the canonical permission sets, correcting a role seeded under an older definition — e.g. a legacy
  `owner = ['*:*']` — with no manual re-seed or DB wipe. The reconcile runs on the deliberate `/__bootstrap__/seed` path
  (which also invalidates caches + refreshes platform-owner sessions); the signup path only creates-if-missing. The
  separate bootstrap `enforceDefaultRolePermissions` step is removed as redundant. Customize by creating NEW roles,
  never by editing system ones (the admin API rejects edits to `isSystem` roles).

- **Session: platform-admin flag.** `loadUserContext` (session-store) computes `platformAdmin` from **system-scoped**
  grants only and exposes it on `session.user.platformAdmin`; it is threaded through the KV snapshot so the client and
  RLS can gate the control plane on a scope-aware flag rather than a name.

- **Admin surface split (shared platform + org).** `/admin` platform pages (users, RBAC, infrastructure, appearance,
  blog studio, taxonomy, security) require platform admin; org pages (own blog, media, members, org settings, audit)
  require `org:admin`. `ProtectedRoute` gains `requirePlatformAdmin`; the admin nav filters by capability so an org
  admin sees only their own sections. Every admin-ish helper is now permission-based, not role-name based:
  `isAdminUser`/`isPlatformAdmin`/`isOrgAdmin` (frontend), `isAdmin` (rbac/utils), `isOwnerOrAdmin` (rbac/app-context),
  and `User.isAdmin(organizationId)` (ottaorm) — the last checks `platform:admin`/`org:admin` scoped to a given org.

- **Bootstrap: `GET /__bootstrap__/seed` maintenance page.** A focused, one-click "Reconcile roles & permissions" UI
  over the existing `POST /__bootstrap__/api/seed` (secret-gated, non-destructive). Runs `ensureDefaultRoles()` to heal
  the built-in system-role permission sets after a framework upgrade — e.g. a legacy `owner = ['*:*']` row — without
  clearing the DB or hand-editing SQL. Reuses the wizard's layout; prefill the token via `?secret=`.

- **Bootstrap: `GET /__bootstrap__/promote-owner` page.** A secret-gated UI over
  `POST /api/admin/platform-owner/promote` to grant an existing account the system-scoped `platform_owner` role — for
  ownership transfer or break-glass recovery when no owner can sign in. Previously curl-only.

- **Admin → Infrastructure → Email.** A platform-admin page (`/admin/infrastructure/email`) over `/api/email/providers`
  and `/api/email/test`: shows configured providers and sends a test email to verify delivery. The email demo is now
  just the (non-privileged) template preview; the privileged test-send/provider status moved to the admin console.

### Fixed (Unreleased)

- **`save()` writes what changed, not the whole row.** A record read from the database wrote every column back on
  `save()`, with the values it had read. Two requests that read the same row and changed different fields ended with the
  first one's field put back, and a row deleted in the meantime came back. `save()` now writes the fields that were set
  and the lists and objects changed in place, and nothing when there is nothing. That goes for a record reached through
  a relation too. The model's hook and the validation still see the whole record, and a field the hook changes is
  written. `updatedAt` is left as the database has it, as a save always left it. Two saves of the same field still end
  with the later one. A record built by hand writes all of its data on its first save, and a model with a static
  `update` of its own is saved through it with the whole record, both as before.
- **A protected post asks for its password again when the unlock ends.** An unlock lasts two hours and ends when the
  post's password changes. On a page that stayed open, the comments then stopped loading without a word, or with a
  toast, and nothing asked for the password. The password form now appears above the comments, the comments stay on
  screen with whatever the reader was writing, and they load again once the password is given. A reaction to somebody
  else's comment on such a post was refused even with a fresh unlock, because the request went without the proof: the
  thread now sends it with every change. `useUpdate` takes `headers` beside `id` and `data`.
- **Filters on the API read a value as the column's type.** A date sent as text matched every row for `$lt` and none for
  `$gt`, the text `"false"` counted as true, and `?field=completed&value=false` found the completed rows: the address
  carries text, and SQLite compares text with a number column without complaint. An ISO date is now read as
  milliseconds, `"true"`, `"false"`, `"1"` and `"0"` as booleans, and `"5"` as 5 for a number column. A value that
  cannot be read as the column's type answers 400 `INVALID_QUERY`, where it answered the wrong rows or a 500. An
  `orderBy` that is no column still gives the usual order, now for any name (`orderBy=constructor` answered 500).
  Parameters the route does not know are still ignored, and `Model.where` in your own code is unchanged.
- **Changing your password keeps you on the page.** The dialog said that it signs you out here too and sent the page to
  sign-in, while the server keeps this device signed in. It now stays, says that the other devices are signed out, and
  names what else a new password ends: connected apps, and after a reset your own API keys too.
- **Keyboard, touch and small screens, in `@ottabase/ui`.**
    - A dialog, sheet, drawer or confirm that is opened by state gives the focus back to what opened it, also when that
      was an item of a menu. Before, the keyboard started again at the top of the page. `useFocusReturn` does it for a
      Radix dialog of your own.
    - A sheet opens with the focus on its panel, not on the first control in it, which was often "Delete". A field that
      should have it says `autoFocus`.
    - A dialog taller than the window scrolls. It was cut at both ends.
    - Clearing a search, a selection or a crop, and saving with `SaveBar`, no longer drops the focus. Toasts stand above
      a `SaveBar` and the foot of a sheet instead of on their buttons.
    - `EmptyTitle` and `LoadFailed` take a `level`: 1 when the message is all the page says, so that page has a heading.
    - `PageSection split` puts its columns side by side by the room it has, not by the window. Beside a rail, a tablet
      broke words into single letters.
    - `SplitPane` can be dragged by finger. Home and End go to its real ends, its values are in one unit, and it takes a
      `label`.
    - Checkboxes, radios and switches have an edge with 3:1 contrast, and placeholders and hints have 4.5:1, in all ten
      presets. The preset test now checks it.
    - Small controls get a larger place to land on touch screens. The rule moved to the base layer, so it no longer
      moves a button that was placed by hand. A `Button` keeps its recipe when a trigger renames its `data-slot`: style
      it through `[data-button]`.
    - A key event without a key, as autofill sends it, no longer throws.
- **A range in a calendar is one band.** The kit's `Calendar` drew a rounded tile for each day, and `@ottabase/ottadate`
  a square-cornered strip with a line under it that showed behind the first and the last day. In both it is now one band
  with the two days as its ends, lighter while you choose, and today is a ring on it. The kit's `Calendar` also shows
  what the next press would take, and no longer makes its days anew at every render.
- **`@ottabase/charts`** writes a name that several rows share once, where it begins: a year of days labelled by month
  has twelve labels. `yTicks` sets the left axis' lines exactly and `indexTickFormatter` the names on the axis alone.
  The hidden table for screen readers no longer widens a narrow page.
- **`@ottabase/ottadate`**: a range that was never applied no longer stays in the field after Escape. "Today" and "Now"
  are closed when they lie outside the limits. The keyboard starts on the first day that can be picked, walks the months
  and years with the arrows and stays in the panel after choosing one. The panel has a name and closes when Tab leaves
  it.
- **A failed save threw away what was typed.** The model hooks showed the new values before the server had answered, and
  a form that follows the record took the rollback for a change made elsewhere. `useUpdate()` now waits for the answer;
  `useUpdate({ optimistic: true })` is for a switch or a star. Names edited in place and a refused restore kept nothing
  either, and do now.
- **`@ottabase/api`**: an error answer without words gets a plain sentence ("The server could not do it. Try again in a
  moment.") instead of "Internal Server Error", or "HTTP 500" over HTTP/2. The same for a timeout and a lost connection;
  the browser's own words are in `details`.
- **`@ottabase/ottaupload`**: a file that uploads on the second try is reported through `onUploadComplete`.
- **A kit's light or dark default is no longer stored as the visitor's own choice**, so a change of the kit reaches
  people who never picked one. `<html lang>` follows the chosen language, and the language button has a name.
- **The home page, README and Quickstart promised too much**: "every query is scoped by the ORM". The policies apply to
  the model API; a query in your own route is not filtered. All four places now say which is which.
- **The blog’s set-up no longer runs on every page of otta-web.** The renderer, about 100 KB of styles and one request
  load with the first page that draws a post. The built-in "content was injected" note is gone.
- **`@ottabase/ottablog`**: a plugin with two callbacks on one hook left the first one running after it was switched
  off, and a priority of 0 counted as 10. The guides to hooks, themes, plugins and Blog Studio are rewritten from the
  code; the old one taught a plugin that does not exist.
- **The photo journal editor stays open while you type a title.** The first letter used to replace the page with an
  error, because a title of one or two letters is too short to save. It is now refused when the journal is saved (#277).
- **`otta strip` leaves the text of copied templates alone.** It read `.ottabase-templates.json` as source code, so a
  marker inside a template stopped it or broke the file (#278).
- **A Vault backup holds what it says, and a restore gives it back.**
    - The list gives the newest finished backups, so health no longer says "no backup yet" while there is one (#281).
    - A prune during a backup leaves that backup's files alone. A backup that stopped half way is cleaned up after a day
      (#282).
    - A backup holds the parent of every row added while it ran. A parent deleted meanwhile can still be missing: with a
      foreign key, the restore leaves the row out, or empties its link under `ON DELETE SET NULL`, and names it. Without
      one, nothing can tell (#283).
    - Two files with the same bytes each come back with their own content type, cache settings and metadata, from
      backups made from now on (#284).
    - A restore no longer deletes rows it has just put back, in a database with `ON DELETE CASCADE` keys.
    - `_objects`, the folder of the stored files, is refused as a backup id. Deleting it used to delete every stored
      file.
- **A quarantined file stays quarantined when a restore finishes in the middle.** Both used to succeed and leave a file
  marked ready whose public copies were gone (#279).
- **A restore that fails leaves nothing public.** When restoring a quarantined file stopped halfway, some of its copies
  were already public again while the file still counted as quarantined, and quarantining it again did nothing. A failed
  restore now hides the file again and purges its URLs, or logs them when they have to be purged by hand. The purge
  covers every size an image could have, and also runs when hiding the file reports an error. A file counts as ready
  before its first copy goes out, so a restore that is cut off does not leave a public file marked quarantined. A second
  quarantine clears whatever is still public, and a second restore brings back copies that are missing. The private
  copies of a restored file stay until the file is deleted, so a failed restore cannot lose it. Errors the files service
  logs have tokens and other secrets removed.
- **`AGENTS.MD` names files that exist.** It pointed to `dev.js`, a `.vscode` folder and `README.MD`, and gave the wrong
  folder for hooks. The `Todo` sample now imports `User` the way the file's own rule says, and agents are told to write
  for the shell they run in instead of one maintainer's Windows machine (#272).
- **The model and CRUD skills name the package manifest.** `ottabase-create-model` and `ottabase-crud` told agents to
  edit arrays in `schemas-helper.ts` and `db-utils.ts` that are gone. Tables, models and policies go in the package's
  manifest. Eight other docs had the same old advice, and following the one on migrations a new table was never created
  (#270).
- **`CommandItem` works with the mouse.** Every item was dimmed and ignored the pointer, because the disabled styles
  matched `data-disabled="false"` too. Now only a disabled item is dimmed and skipped (#269).
- **A failed upload leaves nothing in the bucket.** When R2 stored an object but its answer was lost, the files service
  did not know about the object and never deleted it, so a small copy of an image could outlive the file and the account
  erase. A key is now noted before its put, and a variant that failed is deleted at once. Deleting a public file also
  clears both buckets, because a quarantine or a restore that stopped halfway left copies in the other one, and a file
  deleted while it is being quarantined or restored leaves none behind (#266).
- **`DataTable` headers line up with their cells.** The header of a left-aligned column that can sort or hide stood in
  the middle of the column, because browsers center a `<th>`. The header of a centered or right-aligned column that can
  do neither stood at the left, and so did the one above the action buttons (#265).
- **A right password or code goes through when the count of wrong tries cannot be cleared.** The password change in
  otta-web cleared that count with nothing to catch a failure, so one failed database write answered 500 and kept the
  old password although everything typed was right. The same clear at the second sign-in step lost a recovery code for
  good (spent, no session, refused on the next try), and an authenticator code there or at the app setup confirm
  answered 500. `clearPasswordAttempts` and the second-factor clear now never throw: a failure is logged as
  `auth_password_attempts_clear_failed` or `auth_factor_attempts_clear_failed` (a warning, also at the reset), with the
  counter's identifier left out, and the stale count only refuses sooner until its window runs out. Counting a try still
  fails closed (#264).

- **The replies to a deleted or hidden comment stay on the post.** The post page asked for active comments only and drew
  a reply under the comment it answers, so when a comment was deleted or hidden its replies, and everything below them,
  vanished from the page although they were still active, and the count above the thread still included them. A reply
  whose parent is not in the list, whatever the reason, is now drawn at the top level under a "This comment is not
  shown" line in the parent's place, with its own replies below it. The page still reads active comments only, so the
  count and "Show more" stay exact (#262).
- **The studio's posts list shows a delete or a highlight as soon as the server confirms it.** The list was cached under
  a key the posts model hooks never refresh, so a deleted post stayed listed with its buttons, and a highlighted one
  kept "Highlight this post", until the page was reloaded; a second press sent the same change again. A post deleted in
  the article, blurb or photo journal editor was still listed after the editor returned to the list. The list now sits
  under `['posts', 'list']`, the family the hooks refresh, and the highlight button stays disabled until the list has
  been read again. The same kind of slip hit two other screens: the organization members list did not reload after a
  member was invited, changed or removed (the hooks refreshed a key no query used), and a deleted Brand Kit stayed in
  the gallery. Both reload now. The OttaORM README says which keys the model hooks refresh (#261).
- **The blog's own write routes answer a field the models refuse with a 4xx, never a 500.** A photo journal titled with
  one or two letters, created or renamed, answered "Internal server error", because the `Post` model wants 3 characters
  and the route did not check it; a lead photograph labelled "NY" did the same for an untitled journal. A blog import
  with a short or overlong title, or a tag, category or series name its model refuses, failed the whole request after
  writing the posts before it, and a Studio theme or plugin id sent as a number answered 500. A typed journal title
  shorter than 3 characters now answers 400 "Photo journal title must be at least 3 characters" (422 with
  `fieldErrors.title` through `/api/ottaorm/posts`). Without a typed title the lead photograph's title is used, else its
  caption, whichever first fits a title, else the date title. Import checks titles and term names against the models'
  own rules first: a refused title skips that post with the reason, a refused term name is left off with a warning
  naming it. The theme and plugin ids answer 400 when they are not text. Any other model field rule a blurb or photo
  journal route meets now answers 422 with the field errors, as `/api/ottaorm/posts` does (#263).
- **A scheduled run that was stopped is recorded as failed once.** It was started again every five minutes, with no
  failure saved and nobody told. A run that has not reported back after 16 minutes (it was 5) is now saved as failed,
  `onError` hears of it once, and the task waits for its next regular time. `lockTimeoutMs` changes the limit (#285).
- **An alert that could not be stored is tried again.** It counted as sent, so the same error was silent for an hour and
  no alert existed (#286).
- **The fleet report says when each task runs.** A task has `schedule` and `nextRunAt`, so a board can tell a task that
  stopped being started from one that is not due yet (#287).
- **A scheduled `queue:send-email` task keeps the mail's stream.** The task built its `send-email` job from `to`,
  `subject`, `body`, `template` and `data` only, so a newsletter scheduled with `stream: 'bulk'` was queued without a
  stream and sent as transactional mail: through Cloudflare Email Service when that was configured, from `EMAIL_FROM`,
  and the task reported success. The job now carries `stream` when it is `bulk` or `transactional`, leaves it out when
  the payload has none, and fails the run with `payload.stream must be "bulk" or "transactional"` for any other value,
  so a misspelt stream never goes out as transactional (#260).
- **Two-factor sign-in never turns on without its recovery codes.** Confirming an authenticator app switched it on in
  the same write that accepted the code, and the recovery codes were saved after. If saving them failed, the person saw
  "Internal server error" with two-factor already on and no codes, the next code answered "Start the setup again" and
  starting again "An authenticator app is already set up"; someone who believed the error and deleted the app was locked
  out. A first passkey had the same gap. The code's step is still accepted on its own (one statement, so a code works
  once), but the app is now confirmed in one batch with the codes, and a first passkey is stored in one batch with them:
  when the batch fails nothing turns on and the next code, or passkey, finishes the setup. The confirm matches only the
  app as it was checked (still pending, same secret, the step just accepted): a setup restarted, removed or finished by
  another code in between is refused with 409 `NO_PENDING_SETUP`, and the codes are written only when the confirm
  matched and no other factor is on, so a passkey or an app added at the same moment keeps the codes it came with.
  `VerificationToken.markedSetStatements` builds the codes' statements under a condition, `Authenticator.confirmTotp`
  confirms the app, and `Authenticator.addPasskeyWith` stores a first passkey with them. The Security page reads the
  factors again after a setup step that failed (#245).
- **A mail the provider refuses fails the `send-email` job instead of being logged as sent.** The providers report a
  refusal as `{ success: false }`, not a throw, and the job never looked: it logged "Email sent to" the recipient and
  completed, so the mail was not retried, never reached the dead-letter store, and its reason was lost. With no provider
  configured it logged a warning and completed too. Both now fail the job, so the queue retries it and then keeps it in
  the dead-letter store, and the log carries the provider's reason (addresses taken out, URL-encoded ones too) and the
  job id, never the address. On a public demo, mail held from a stranger still reports as sent when the dev-mail store
  cannot keep its copy (the failure is logged), so the job does not retry held mail. The other sends that ignored the
  answer now log a refusal as one `mail_refused` event without the address: the verification resend and the password
  reset (their answers and cooldown stay the same for every address), registration (which now answers
  `verificationSent: false` when the mail was refused), the organization invite and the demo welcome (#247).
- **The studio offers publishing only to someone who may publish.** In platform mode (the default) only a platform
  administrator may put a post live, but every writer saw Publish now in the editor, Publish in the short-post box, the
  blurb and photo journal editors, and Published and Scheduled in their status selects. Pressing one answered 403, saved
  nothing, and the editor said "Failed to save post. Please try again." A shared `useCanPublishBlogPosts` hook now
  follows the server's rule (a platform administrator in platform mode, `posts:publish` or a platform administrator in
  org mode): someone who may not publish is offered drafts only, a status an item already has stays selectable, and a
  short line says who publishes. The translations panel follows the same rule. A draft with a publish date is no longer
  turned into a scheduled post for them, and the schedule field is disabled. When the server refuses a save with 403,
  the editor now shows the server's reason (#249).
- **The blog's Settings page and tab are offered only to someone who may use them.** In platform mode (the default) only
  a platform administrator may change the blog's languages, themes and plugins, but `/studio/settings` and the Settings
  tab asked only for `org:admin`, which every new sign-up holds in their own workspace. They got the whole page, and
  every save answered 403. The page now asks for a platform administrator in platform mode (`org:admin` stays the rule
  in org mode), and the tab follows the same rule through a shared `useCanManageBlogStudio` hook. Under
  `/admin/content/blog` the tab now also needs a platform administrator, since the page it opens is a platform-only
  admin page in every mode (#252).
- **A platform admin who picks Platform in the organization switcher keeps it after a reload.** The app's session sync
  ran on the first render, before the session had loaded, found no user and cleared the stored choice. When the session
  arrived the switcher went back to the admin's own workspace and requests carried its id in `x-org-id`, with nothing on
  screen saying so. The sync now waits for the first session read before it resolves or stores the active organization.
  The same wait keeps a remembered organization when the session that arrives names none. Requests sent before that
  first read settles name the remembered choice in `x-org-id` too, before the cached session's workspace (#251).
- **`otta new` reports only npm packages as dropped dependencies.** Since strip drops a footprint's `package.json`
  scripts, `otta new --minimal` listed `script gen:screenshots` among the dependencies it dropped, because it read them
  from the plan's text, and `otta presets check` then looked for imports of that name. The strip plan now returns
  `dependenciesDropped` and `scriptsDropped` as lists, and `otta new` reads the first. The CLI README says that
  `otta add` brings back a footprint's paths, not its other dependencies or scripts.
- **The answer of init says whether the code can use the database.** It said "up to date" after it had skipped a
  `NOT NULL` column without a default: `success` is now `false` and `message` names the column (#290). A column the code
  no longer has is only named, so `/api/admin/init` of the Worker template no longer answers 500 for it (#291). When
  such a column must have a value, the table refuses new rows, and then `success` is `false`. The Migrations page and
  the setup wizard say so too.
- **`otta deploy` and `cf:setup` create only what `wrangler.jsonc` declares.** They made a database, a KV namespace, a
  bucket and a queue with a preview copy of each, whatever the app used. `cf:validate` checks the same list. A binding
  without a name gets one that says its env, so a preview or staging never gets production's. `cf:setup` no longer says
  "Setup Complete!" after a failure: it names what is missing. The preview KV namespace is `<worker>-kv-preview` now,
  like the other preview copies. If you had one, the next `cf:setup` makes a new, empty one; the old one stays in your
  account until you delete it (#288).
- **`otta strip` takes a script with what it runs.** The web template's `gen:screenshots` script runs
  `scripts/gen-screenshots.mjs`, which needs `@ottabase/screenshot`. Stripping `demo` (every preset does) deleted the
  file and kept the script; stripping `screenshot` kept both, with the package gone. A footprint can now list the
  `package.json` `scripts` it owns, and strip removes them in the same edit as its dependencies. `demo` and `screenshot`
  both list `gen:screenshots`; the file stays with `demo`, whose pages it shoots.
- **A new app is called by its own name.** `otta new web my-app` renamed the app in `ottabase.config.ts` only. Init and
  the bootstrap wizard still created the default brand kit as "Ottabase" (which social images use before the app's
  name), `index.html` kept "Ottabase Template App" as the tab's title, and the legal pages spoke of the features
  "described at https://ottabase.com". The brand kit now takes the config's `appName`, and `otta new` writes the app's
  name into `index.html` and `https://example.com` into the legal `siteUrl`, which the `legal:config` health check
  reports until it is set. That check now also names a placeholder `contactEmail` or `privacyEmail`, such as the
  template's `noreply@example.com` sender.
- **The i18n language-switch tests hold on a slow machine.** Four of them clicked before React had run the effect in
  which react-i18next starts to listen for language changes, so now and then the switch was lost and the test failed.
  They await the first render in `act` now, and a new test forces that gap and checks the switch is still shown.
- **A long comment list keeps its authors and reactions.** `GET /api/ottaorm/comments` with more than 100 rows came back
  with no `_user` and no `reactions` on any row, still as a 200: the reactions were read with one `IN (...)` of every
  comment id, D1 binds at most 100 parameters, and the error ended in an empty `catch`. `CommentReaction.reactionsFor`
  now asks in groups of 90, and a failed lookup is logged. Verified locally against the same limit, not on a deployed
  Worker.
- **Leaving a blog post clears its title and head tags.** A post opened by its address comes from the Worker with its
  title and its canonical, description, Open Graph, Twitter and JSON-LD tags in `<head>`. After a link to Home or Login,
  the tab still showed the post's title and the head kept every one of those tags: `SEOHead` took the post's title for
  the page's original one and put it back, and removed only the tags it had made itself. It now restores the app's name
  and removes the Worker's tags (`data-blog-seo`) when the post's page goes, so the blog list no longer keeps the post's
  canonical and Article JSON-LD either.
- **The phone menu is a real modal.** The header's menu on phones said it was a modal dialog but did not act as one:
  focus stayed on the menu button, Tab walked the page under the overlay, Escape did nothing and Close dropped focus on
  `<body>`. It is built on the UI kit's `Sheet` now, like the admin area's phone menu: focus moves in when it opens, Tab
  stays inside, Escape closes it and focus goes back to the menu button. This is the phone menu of every layout with
  links in the header, and of the drawer layouts.
- **Mail goes out from the sender in `ottabase.config.ts`.** `email.from` and `email.sesRegion` were read by nothing
  that sends mail: the app sent from `noreply@example.com` and called SES in `us-east-1` unless `EMAIL_FROM` and
  `AWS_REGION` were set, so a provider refused the mail of an app that set its sender only in the file. The app's mailer
  now takes both from the resolved config, where the env variables still win. The template's `.env.example` no longer
  sets `EMAIL_FROM` and `AWS_REGION`, so a copied env file does not shadow the config.
- **The media lightbox is a modal dialog.** Both viewers (`MediaLightbox` and `MediaImmersiveLightbox`) opened as a
  plain overlay: focus stayed on the button behind it, Tab walked out into the page, and screen readers were not told a
  viewer had opened. They now render in a modal dialog named after the item: focus moves to Close when it opens, Tab
  stays inside, Escape closes it and focus goes back to the opener. The full-screen backdrop is a mouse-only click
  target, no longer a second "Close" button in the tab order. Opened from inside a dialog built on the UI kit's
  `Dialog`, such as the blog editor's version preview, the viewer stacks above it and Escape closes only the viewer.
  `@ottabase/medialibrary` now depends on `@radix-ui/react-dialog`, the primitive the UI kit's `Dialog` uses (#236).
- **A platform admin sees the platform's own audit rows.** Audit rows written with no organization, or with `system`,
  never showed in the audit log, even for the platform's owner: the route showed them only when the caller's active
  organization was `system`, and a signed-in owner is always acting in a real organization, their workspace. The route
  now asks whether the caller is a platform admin (a system-scoped grant, read live), which the admin guard returns as
  `platformAdmin`. Tenant rows are unchanged: an admin, the platform owner included, sees only the organizations they
  are an active member of (#234). Two other admin checks moved to the same live answer: the hub's model list, and who
  may search every user in `/api/admin/users` (a platform admin acting in their workspace now can; a system-scoped role
  without the platform grant no longer can).
- **An organization's owners and admins can open and manage its members again.** Every call to
  `/api/admin/organizations/:id/members` answered 403: the route read the acting user's id as `user.id`, and the admin
  guard hands routes a `User` model, which has no such property. The owner-only rules in the same file read it the same
  way and would have been skipped rather than enforced. The guard now gives routes `userId` and `userEmail` (the
  account's current email, else the session's), the members routes use them, and an owner-only rule refuses when there
  is no acting user. A member who has an account can no longer be set back to `invited` (400): nothing would ever
  activate the row again, and the members page no longer offers it. The same fault left `GET /api/admin/users/:id`
  without the memberships the caller shares with that user, and CrudHub audit rows without the person who made the
  change; both are fixed (#226).
- **Turnstile works in local development.** With both keys set (Cloudflare's test keys, as the config comment suggests),
  the local Worker checked every public form, but in development Vite serves the pages and nothing added the site key to
  them: no widget, and registering or signing in with a password was refused with 403 `TURNSTILE_FAILED`. The Vite dev
  server now adds the same `<meta name="turnstile-site-key">` the Worker adds in production, reading the keys where
  `wrangler dev` reads them (`wrangler.jsonc` vars, then `.dev.vars`, else `.env` and `.env.local`). Only the site key
  reaches the page, and a build is not affected (#228).
- **The home page is served through the Worker, so forms reached from it pass the bot check.** `/` matched the built
  `index.html` and Cloudflare served it without running the Worker, so it had no Turnstile site key and no brand CSS. A
  visitor who opened `/` and followed a link to register or sign in saw no widget and was refused with 403
  `TURNSTILE_FAILED`; opening `/register` directly worked. Every assets block in `apps/otta-web/wrangler.jsonc` now has
  `"run_worker_first": ["/"]`. Each visit to `/` is one Worker request (it was none), and the bootstrap gate and the
  lockdown now cover the home page too. An app created earlier needs the same line in its own `wrangler.jsonc` (#227).
- **Layouts with their navigation in the header have a menu on phones.** Below 768 px the header's links are hidden, and
  the `homepage`, `marketing` and `landing` presets (any layout with `navigation: 'topbar'`) showed nothing in their
  place, so a phone had no way to reach them. The header now starts with a menu button below 768 px that opens the
  navigation drawer: the `mobile-nav` menu when one is bound, else the `header-nav` menu, else the default links.
  Choosing any link closes the drawer, and the button has a name for screen readers. Desktop headers and the drawer and
  sidebar layouts are unchanged (#232).
- **A scheduled task no longer spends KV writes on every run.** With a queue bound, each run of a database-scheduled
  task is a `cron:run` queue job, and the queue recorded every finished job in KV: two writes a run, so the every-minute
  `landing:notify-leads` task alone made 2,880 writes a day on an idle app, past the 1,000 a day of Workers Free. A
  scheduled run is now recorded on its task row only (Admin › Cron), where a task that fails already shows its error; a
  `cron:run` job that could not run or be saved after its retries is still counted, listed and dead-lettered in the
  queue. Admin › Queues says so on the `cron:run` row. Verified locally against the Worker's own handlers, not on a
  Cloudflare account (#230).
- **`otta deploy` no longer tells you to rerun with `--url` to move to a custom domain.** The deploy sets `AUTH_URL`
  once and never overwrites it, so that rerun left the mail links, the OAuth redirect and passkeys on the `workers.dev`
  address without a word. The next steps now give the command that changes it
  (`wrangler secret put AUTH_URL --env <env>`), a deploy given `--url` while `AUTH_URL` exists says that it was not
  changed and prints the same command, and the `--url` help and the README say it is stored by the first deploy only
  (#229).
- **`@ottabase/ui-datatable`: the column header menu is no longer cut off by a short table.** The menu was drawn inside
  the table's scrolling container, so with one or two rows, or none, "Descending" and "Hide column" fell below the
  container's edge and could not be clicked, and the table grew a scrollbar. It is now the `@ottabase/ui` dropdown menu,
  drawn outside the table and kept inside the window, with arrow keys and Escape. The JSON quick look in CrudHub list
  cells (`@ottabase/forms`) had the same fault and is fixed the same way (#235).
- **A post shows all of its comments (#231).** The blog post page asked for its thread without a page or a limit, so the
  list route answered with its first 15 rows, oldest first: from the 16th comment on nothing appeared, the count stopped
  at 15, and a reader who posted did not see their own comment. The thread now loads 50 at a time with a "Show more
  comments" button, takes its count from the route's total, and after a post or a reply loads on to the end, where the
  new comment is. `useInfiniteList` in `@ottabase/ottaorm/client` gains a third argument, `{ enabled }`, and the README
  says what `useList()` returns when it is given no window.
- **`MediaLightbox` gives the media the full width when `showMetadata` is false (#237).** The details panel was left
  out, but its 22rem grid column stayed, so from 768 px up the image was narrower than it could be and sat left of
  centre beside an empty strip. The second column is now declared only when the panel is drawn.
- **Closing the media viewer ends the fullscreen it started (#238).** The fullscreen button in `MediaLightbox` and the
  immersive viewer makes the whole page fullscreen, and closing the viewer left the page that way with the button gone.
  Both viewers now share one hook, `useViewerFullscreen`: Close, the backdrop, Escape, Back and an unmounting parent all
  end a fullscreen the viewer asked for, and a page that was already fullscreen is left alone. The button's label also
  starts from the page's real state.
- **Calendar invitations sent to an app keep their attachment (#233).** `parseRawEmail` and `parseInboundEmail` in
  `@ottabase/postmaster` returned every `text/calendar` and `application/ics` attachment with a size of 0 and no
  content: the mail parser hands calendar parts over as a typed array, and only an `ArrayBuffer` was accepted. Any typed
  array is now copied to its own `ArrayBuffer`, and `size` is taken from the result. The parser decodes a calendar part
  as text, so those bytes are UTF-8 with LF line endings.
- **The two-factor page tests no longer fail a run now and then.** The six-digit code field re-reads its selection on
  timers at 0, 10 and 50 ms that it never cancels. `TwoFactorPage.test.tsx` and `SecurityPage.test.tsx` both end with
  the field on screen, so on a busy machine a timer could fire after the file's DOM was gone, throw
  `window is not defined`, and fail the whole test run with every test passing. Both files now wait out the timers
  before they finish.
- **An app's `type-check` checks only that app.** otta-web and otta-worker ran their tsc projects with
  `pnpm run --parallel`, which is a run across the whole workspace: each app's `type-check` also ran every other
  workspace's `type-check:*` scripts. Under turbo, otta-worker's task then type-checked otta-web before otta-web's own
  dependencies were built, which fails wherever they are not built yet, as on a fresh CI runner. Both scripts now pass
  the script regex alone, which stays inside the package and still runs its projects side by side.
- **An account can be created without a name again (#225).** `User.name` carried the `required` rule while the column is
  nullable, so every flow that makes an account before anyone has typed a name was refused by the model: a magic link
  for a new address answered 500 `AUTH_ERROR` (and spent the link), an OAuth profile without a name bounced to the login
  page, and registering or creating the platform owner with the name left blank failed too. The rule is gone;
  `PATCH /api/users/me` still requires a name of its own accord. `nameless-account.test.ts` runs the magic-link and
  OAuth callbacks through the real `User` model.
- **Stripping a feature from otta-web takes all of its files.** `footprints.json` lists the Turnstile test under `demo`,
  the blog-unlock test under `ottablog` and the admin comments page under `comments`, and stripping the demo no longer
  leaves an empty `describe` block in the router dispatch test.
- **A session a two-factor policy confines no longer logs the person out.** Its 401s off `/api/auth/*` now carry
  `X-Session-Ended: two-factor-setup` (new `isTwoFactorSetupPending` in `@ottabase/auth/backend`), and otta-web's API
  client keeps the session instead of clearing it, so the setup gate can keep the person on `/security` rather than
  looping through the login page. The wrong-code limit's docs now say what it is: a per-person KV count that parallel
  requests can outrun, bounded by the per-IP rate limit on the two-factor routes.
- **`otta add pro` no longer stops at a Pro folder with nothing to wire.** A bundle's members are now the packages that
  carry an `ottabase` descriptor; a tool shipped alongside them (Pro's review action) is left out instead of failing the
  whole add with "has no ottabase descriptor".
- **`@ottabase/auth`: a failing sign-in handler escaped the router's catch.** `handleAuthRequest` returned each
  handler's promise from inside its `try` without awaiting it, so a thrown error (a database outage mid sign-in)
  rejected past the generic 500 and its redacted log. Every handler is awaited now.
- **ottaai: "Test key" failed good keys on current models.** The test call sent `temperature: 0`, which Claude 5.x and
  OpenAI's reasoning models (GPT-5, o-series) reject with a 400, so a working key read as failed. It sends no
  temperature now. `handlers.verifyJson` (off by default) makes the test ask for a small JSON object, for an app whose
  tasks require `json`: a model that cannot answer in JSON fails on the form as `INVALID_RESPONSE`, not on every later
  call.
- `pnpm install` works on pnpm 11 and later. They no longer read the `pnpm` field of package.json, so the list of
  dependencies allowed to run install scripts (esbuild, workerd, sharp, @swc/core, unrs-resolver) was ignored and the
  install stopped with `ERR_PNPM_IGNORED_BUILDS`. The list is `allowBuilds` in `pnpm-workspace.yaml` now, which pnpm
  10.27 reads too. The root package.json drops its `workspaces` list (pnpm reads only `pnpm-workspace.yaml`'s, and the
  two had drifted) and requires pnpm 10.27 or later, as QUICKSTART already said.
- A range `Slider` shows every thumb (it rendered one whatever its value), with `thumbLabels` to name them, and an
  indeterminate `Checkbox` shows a dash instead of a check.
- `@ottabase/ui-cropper` did not type-check in a program that also loads the Workers types (their HTMLRewriter
  `Element.append` hides the DOM's multi-node one); it appends one node at a time.
- `otta deploy` took a binding name (`"binding": "CACHE_R2"` in otta-cache) or a Durable Object class for a placeholder
  and refused to deploy without a value for it (GitHub's deploy too, through its own copy of the rule, which is gone).
  Values of `binding`, `class_name`, `name`, `service`, `entrypoint` and `script_name` are names, never ids to fill.
- GitHub's package cache left out `packages/pro/*/dist`, so a repository with Pro built its apps without Pro's packages
  in the deploy jobs.
- `otta deploy --all --url`/`--owner-email` would have set the same `AUTH_URL` and owner on every app; refused now.
- `--changed-since` compared with HEAD, so locally an uncommitted edit counted as no change; it compares the working
  tree, relative to the workspace root, and deploys when a package is its own git checkout (Pro cloned into
  `packages/pro`) that the diff cannot see. It reads the diff NUL-separated (a path with a space or an accent was quoted
  by git and matched nothing) and without rename detection (a file moved out of an app did not count for it).
- `otta start --env` read `cloudflare-config.json` with its own lax rules; it uses the deploy's strict reader now.
- `otta deploy --watch-paths` printed `apps/<app>/**`, a form Workers Builds' build watch paths do not document; it
  prints their `apps/<app>/*` (one `*` matches nested paths too).
- The pre-commit hook still carried the two lines husky 9 deprecates (and husky 10 fails on).
- `otta new` named a new app's database, public bucket and queue after it, but not its private files and backups buckets
  (`ottabase-files-private`, `ottabase-vault`, in every env), so a second app in the account shared them with the first.
  Every resource the template names after the framework is the app's own now, as `ottabase-<app>-…`
  (`ottabase-my-app-db`, `ottabase-my-app-vault-staging`), the worker template's too (it named them after itself).
- `otta new` left more of a new app shared with its template:
    - **CI values.** Its placeholders kept the template's names (`D1_DATABASE_ID`), and CI's values are one bag for
      every app, so a CI deploy of the new app ran against the template's database. Each becomes `OTTABASE_<APP>_<NAME>`
      (`CLOUDFLARE_ACCOUNT_ID`, the account's, stays), and `otta new` prints the ones CI must have.
    - **Identity.** A new web app kept `appId: 'otta-web'`, which scopes rows such as alerts in a database apps may
      share, and `APP_ID=otta-web` in `.env.example`, which outranks it in dev. Both take the app's name, `appName` and
      the company its title; the health route, the logs and the app package read them instead of their own `'otta-web'`.
    - **Rate limiters.** Its `namespace_id`s, unique to the Cloudflare account, were otta-web's, so the two apps shared
      counters. Each distinct id gets the next one no app in `apps/` holds.
    - **Dev ports.** It listened on otta-web's 3003/3004. Each port moves to the first one no app declares, wherever the
      app writes it (start URLs, wrangler's `dev.port`, the Vite config, scripts, docs).
    - **Landing apps.** A new one was given `<name>-db` and `<name>-bucket`, which `otta deploy` would have created
      empty, while it reads what a web app's admin writes. It pairs with a web app now (`--web <app>`, or the only one
      there is): that app's database and bucket names, database-id placeholders and `appId` in every env, its dev state,
      and its ports in the README.
    - A name long enough to push `ottabase-<app>-files-private-preview` past Cloudflare's 63 characters is refused.
- Two apps on one host (every app on `127.0.0.1` in dev: cookies ignore the port) overwrote each other's session, CSRF
  and OAuth-state cookies. With `APP_ID` set they are `ottabase.<APP_ID>.<kind>`.
- `pnpm dev:fe`, `dev:be`, `build` and `build:app` ran otta-web whatever `ottabase.defaultApp` said; they follow it now,
  as `otta build`/`test`/`lint`/`type-check`/`clean` do without an app. CI checks the generated Cloudflare types of
  every app that declares `cf-typegen:check`, not otta-web's alone.
- Creating an app had no walkthrough: `docs/NEW_APP.md` covers template, presets, pairing, what `otta new` sets, dev,
  deploy and CI, and the agent skill `ottabase-new-app` the same for agents.
- Protected post unlock had no rate limit, so a post's password could be guessed.
- Comments on platform-mode blog posts failed for everyone (the core policy required an organization).
- Alt text picked from the media library reaches editor blocks (the kit read `altText`/`originalName`, the picker sends
  `alt`/`name`).
- Saving a post in the admin keeps its `seoMeta.ogImage`.
- Menu item images go through `sanitizeUrl` before `src`.

- **The shared rate limiter ignored the Workers binding.** A real rate-limit binding answers only `{ success }`;
  `getRateLimitData` discarded that answer and let the KV counter decide. The binding's verdict decides now.
- Deploy: the placeholder substitution (`.github/scripts/substitute-wrangler-secrets.py`, and `otta deploy`) replaces a
  placeholder in value position only. `"CLOUDFLARE_ACCOUNT_ID": "CLOUDFLARE_ACCOUNT_ID"` used to come out as
  `"<id>": "<id>"`, so production had a var named after the account id and `env.CLOUDFLARE_ACCOUNT_ID` was unset.
- otta-web: `/demo/*` pages no longer scroll inside the page. The demo layout's content was its own scroll container
  inside the window's, so a page taller than it (the charts demo) showed a second scrollbar and took the wheel first.
  The window is now the only scroller, and the demo sidebar sticks below the app header instead of sliding under it.
- `@ottabase/ui` Dialog and AlertDialog fade up into place (8px rise from 98%) instead of swooping in from the top left.
  Their Tailwind 3 `slide-in-from-left-1/2` / `-top-[48%]` offsets stacked on Tailwind 4's separate `translate`
  centring. Spotlight's palette had the same offsets. Popovers, menus, selects, hover cards and tooltips now zoom from
  the side they open on (Radix's transform-origin) instead of their own centre.
- otta-web: `/demo/ottaforms` (and every `@ottabase/forms` screen) threw "useApiClient must be used within an
  OttaQueryProvider configured with apiClient". The forms package, compiled from source, read `@ottabase/ottaorm/client`
  from dist, a second copy of the context. `vite.config.ts` aliases it to source as it does `@ottabase/premium/react`,
  and the single-instance test now covers both.
- `@ottabase/ui` Toggle: a toggle on its own is visible again. Its default look was a segmented-control segment (the
  pressed one lifts onto the surface), which needs a ToggleGroup's track and vanishes on a card. A standalone toggle now
  has a hover fill and the soft brand fill when pressed, and stands as tall as a segmented control of its size; a
  default ToggleGroup's items take the new `segment` variant. The selected Tabs underline is 3px.
- `@ottabase/ui` RadioGroup: items are true circles that a flex row cannot squeeze (they were missing `shrink-0`), on
  the field edge like Checkbox, filled with the brand colour when chosen, with a centred CSS dot in place of an
  off-centre icon.
- `@ottabase/ui` ResizablePanel keeps at least 10% of its group unless `minSize` says otherwise, so a handle can no
  longer squeeze a pane to nothing.
- `@ottabase/medialibrary`: a video that cannot play (a blocked host, a codec the browser lacks, a page served instead
  of a file) shows its poster, a plain message and a link to the file instead of the browser's error text, and the
  thumbnail is the poster while a video loads.
- `@ottabase/ui` Command: a page with an inline command list below the fold no longer jumps down to it on load. cmdk
  scrolled the item it selects by itself on mount into view; items now follow the selection only while focus is inside
  the command.
- `@ottabase/ui` Calendar: day cells are 36px squares again, with space between weeks. The day button's `size-auto` had
  overridden its height, so every row collapsed to its text.
- UI base styles: native controls and scrollbars no longer turn dark on a light page when the OS is in dark mode (the
  old `ui-base` rule keyed `color-scheme` off the OS, not the app theme), and pages no longer force a 380px minimum
  width, which made 375px phones scroll sideways.
- `@ottabase/ui`: the `sidebar` entry's built file imported a hook from outside the package (`../../hooks/use-mobile`);
  the hook now sits beside it. `next-themes`, which the theme provider and `DarkModeToggle` import, is a declared peer
  dependency: the toggle has to talk to the same copy as the app's provider, which a second installed version would
  silently break. The package type-checks clean again: `preserveSymlinks` made Radix's types unresolvable under pnpm
  (185 errors). A test now checks the sources against the build entries and the `exports` map, so a relative import that
  `dist` lacks fails in CI instead of in a consumer.
- Type-check is green across the workspace again: the cron and email test mocks are typed against the current
  `workers-types` and Vitest, `hello-world` resolves Storybook's exports-only types, and `ottamenu` has a
  `tsconfig.json` of its own (it was being checked as part of the root project and failing on its references).
- otta-web's build no longer warns about a CSS syntax error: Tailwind was reading a vault test's `/[-:.]/` as the
  utility `.[-:.]`, so tests and stories are excluded from its content scan.
- `BlogPagination` buttons are `type="button"` (they submitted an enclosing form), the current page carries
  `aria-current="page"`, and the unused `perPage` prop is gone.
- **Generic CRUD is now DEFAULT-DENY (allowlist).** `/api/ottaorm/*` previously allowed any registered model except an
  explicit denylist — which repeatedly missed sensitive tables (`user_roles`, then `user_group_members`). It now serves
  ONLY an allow-list of app-data models (posts/taxonomy/media/comments/organizations/todos); every other model —
  grant/auth/system tables and app-global control-plane data (e.g. `user_group_members`, `menu_slot_assignments`,
  `ottablog_themes`, `audit_logs`, `sessions`) — is refused with `CRUD_NOT_ALLOWED`. This closes the
  `user_group_members` self-grant vector (an authenticated user could `POST` themselves group ownership) and any future
  same-class model by default. `menu_slot_assignments` also gains `requirePlatformAdmin` in RLS as defense-in-depth.

- **Roster takeover — admin tier closed.** The prior fix stopped a plain member, but an org **admin** could still
  `PATCH self {role:'owner'}` (granting owner was unguarded) and then evict the founder. The update/remove/invite
  handlers now enforce a role hierarchy: only an OWNER may grant, modify, or remove owner-level membership.

- **Bootstrap secret brute-force oracle throttled.** Every `/__bootstrap__/*` endpoint (esp. the read-only
  `GET /api/status`) returned 401-vs-200 on secret correctness with no rate limit — a free oracle that made the promote
  endpoint's own limiter moot. Failed secret attempts are now IP-rate-limited at the shared `isValidSecret` choke point
  (best-effort; only real 429s block, so a missing limiter never breaks bootstrap).

- **Org creation is now all-or-nothing.** With the `ownerId` fallback removed (see stale-ownership fix), a partial
  failure between the `organizations` and `organization_members` inserts would orphan the org (unreachable even by its
  creator). All **three** org-creation paths — generic CRUD, `provisionDefaultOrganizationForUser`, and the first-user
  bootstrap `createPersonalOrganizationIfMissing` — now compensating-delete the org if the owner membership can't be
  written. (The bootstrap path was missed in the first atomicity pass; it does two raw non-atomic D1 inserts.)

- **Cross-tenant bypass is now scope-aware.** `enforceOrgMembership` (the RLS defense-in-depth tenant check) gated its
  super-admin bypass on the `*:*` permission STRING, which an org-scoped/legacy grant can carry without being a platform
  admin. It now gates on the scope-aware `SecurityContext.platformAdmin` flag — consistent with the `checkAccess`
  platform gate — so only a genuine platform admin may act across tenants; a stale org-scoped `*:*` cannot.

- **Secret-gated throttles share one fail-open policy.** The bootstrap-secret check and the platform-owner promote
  endpoint handled a missing rate-limiter binding inconsistently (one ignored the 500 and proceeded, the other 500'd the
  whole request). Both now use a shared `enforceBruteForceThrottle`: a real 429 blocks, but an unavailable limiter FAILS
  OPEN behind the secret gate **with a logged warning** — so a misconfigured binding can't brick first-run bootstrap or
  break-glass ownership recovery, and the degraded state is diagnosable. Added coverage for the limiter counting/window
  logic and the org-creation compensating-delete rollback.

- **RBAC Permissions Matrix un-broken.** `useRBAC`'s role hooks now target `/api/admin/roles*` (platform-scoped) instead
  of the now-blocked generic `/api/ottaorm/roles`, so the permissions matrix — linked from the RBAC Roles page — works.

- **CRITICAL — unauthenticated privilege escalation via generic CRUD on RBAC grant tables.** `user_roles`, `roles`, and
  `permissions` were registered OttaORM CRUD models with no permission gate, so `POST /api/ottaorm/user_roles` could
  mint a `platform_owner` grant and `GET` could dump all grants — no session, secret, or rate limit. Hard-blocked all
  three in `ottaorm-crud.ts` and added `requirePlatformAdmin` to their RLS as defense-in-depth. Use `/api/admin/roles`
  and the org-members / promote endpoints (all platform-admin scoped). (`roles`/`permissions` were previously only
  _accidentally_ fail-closed by an RLS-field/column mismatch — now intentionally gated.)

- **CRITICAL — org roster takeover by a rank-and-file member.** `assertRosterAccess` accepted any active membership
  (`isMember`), and `requireAdminAccess({scope:'either'})` resolves admin status against the caller's OWN org (where
  every signup is `org:admin`), so an invited `member` of org O could self-promote to `owner` and evict the founder. The
  roster guard now requires an OWNER/ADMIN membership in the TARGET org (`isOwnerOrAdmin`).

- **HIGH — stale-ownership cross-tenant access.** `Organization.ownerId` is stamped at creation and never cleared, and
  two paths trusted it: (a) `OrganizationMember.organizationIdsForUser` unioned owned orgs into `memberOrganizationIds`
  — which `getSecurityContext` uses to decide whether a client-supplied `x-org-id` is honored as the caller's active
  org, and which `enforceOrgMembership` uses as its defense-in-depth set. So a removed ex-owner (whose co-owner remains)
  could set `x-org-id: O` and get O pinned as the tenant scope for `/api/ottaorm/*`, giving live read/write of O's
  tenant data — e.g. read O's full `audit_logs`, inject `posts`/`media` — not just a metadata leak. (b) The
  `organizations` RLS policy fell back to `{ ownerId }` when membership resolved to an empty set, letting the same
  ex-owner read/write the org record. Fixed both: `organizationIdsForUser` uses ACTIVE MEMBERSHIPS only (owners always
  have an active owner membership), and the `organizations` filter denies on a resolved-empty set (falls back to
  ownership only when membership is genuinely unresolved/undefined).

- **System-role edits + self-heal reconciled.** `PATCH /api/admin/roles/:id` now rejects edits to `isSystem` roles
  (mirrors DELETE), and `Role.ensureDefaultRoles()` gained a `heal` flag: the signup hot path is create-if-missing only
  (no silent revert, no unbounded session churn), and the reconcile runs only on the deliberate `/__bootstrap__/seed`
  path — which now also invalidates the RBAC cache and refreshes platform-owner sessions so healed permissions take
  effect. **Deploy note:** after deploying, run `/__bootstrap__/seed` once; existing non-platform sessions pick up
  role/permission changes (and the `platformAdmin` flag) on their next sign-in.

- **Promote-owner endpoint hardened.** `POST /api/admin/platform-owner/promote` now rate-limits by IP (like
  register/reset) and normalizes the email (trim + lowercase) so a correct-but-miscased address on this break-glass tool
  no longer 404s.

- **`User.isAdmin()` requires an organization.** Removed the scope-blind "admin somewhere" default (it returned true for
  nearly everyone); `isAdmin(organizationId)` now answers "admin in this org".

- **RBAC Roles admin page was wired to a dead endpoint.** `RBACRolesPage` called the unregistered `/api/rbac/roles`
  (404) instead of the real, platform-scoped `/api/admin/roles*`; role definition management now works from the UI.

- **Removed the non-functional Notifications admin page.** It posted to `/api/admin/notifications/{send,system-alert}`,
  which were never implemented (no notification model/delivery/history — the "history" and stats were hardcoded mocks).
  Dropped the page, route, and nav entry rather than ship a fake admin surface. A real notifications subsystem can be
  designed later as a proper feature.

- **Security: closed several `/admin`-adjacent leaks** surfaced during the RBAC audit — app-global blog taxonomy
  (`series`/`categories`/`tags`/`post_tags` + link tables) was writable unauthenticated (now requires `org:admin`);
  brand kits/layouts/menus and the blog Studio were reachable by any org owner (now platform-scoped); organization
  `plan`/`status` could be self-upgraded by any member (now stripped from non-platform-admin writes); the migration
  endpoint failed **open** when `ENVIRONMENT` was unset (now requires an explicit `development` value); and
  `GET /api/ottaorm/models-metadata` and `GET /api/system/kill-switches` were unauthenticated (now platform-scoped).

### Added (Unreleased)

- **Premium Packages framework — `@ottabase/premium`.** Sell add-ons for an Ottabase app, or install someone else's,
  without either side writing integration code. One `definePremiumPackage()` manifest carries everything a paid package
  contributes — Drizzle tables, migrations, OttaORM models, API routes, admin nav, entitlements and lifecycle hooks —
  and installing one starts with the new `apps/*/ottabase/config.premium.ts`. Premium Packages deliberately bypass the
  free-package wiring (`config.migrations.ts` PACKAGE_REGISTRY, `config.routes.ts`, `ottabase.config.ts`,
  `db-utils.ts`): runtime integration is derived from the manifest list. Drizzle's static schema export and any rendered
  admin page remain explicit build-time adapters, verified by the premium-registration test.
    - **Licensing is offline.** A license is a compact signed token (`otta_premium_v1.<claims>.<sig>`, ECDSA P-256 via
      Web Crypto) verified in microseconds with no network on the request path, so a vendor outage cannot take a
      customer's feature down and customer traffic patterns never reach the vendor. The stated cost: an offline token
      **cannot be revoked before it expires** — expiry is the revocation mechanism, and subscription vendors mint
      short-dated tokens.
    - **License sources, in precedence order:** `PREMIUM_LICENSE_<KEY>` → the `PREMIUM_LICENSES` JSON map → a key pasted
      in the admin UI (KV). Env wins deliberately, so the key in your infrastructure config is the key actually in
      force. `PREMIUM_PKG_<KEY>=false` is the kill switch, independent of licensing. A package with no
      `licensePublicKey` is free by construction.
    - **Six states, and a free tier that survives them.** `active` / `grace` (expired inside `graceDays`, still serving)
      / `expired` / `invalid` / `unlicensed` / `disabled`. A non-serving license collapses to the package's
      `freeFeatures` and `freeLimits` rather than to nothing — a customer whose card expires keeps their data and their
      basic path; only the paid surface closes.
    - **Enforcement on the server, hints in the browser.** `requirePremium` / `requirePremiumFeature` /
      `requirePremiumLimit` answer **402 PAYMENT_REQUIRED** with machine-readable `metadata` (package, reason, limit,
      purchase URL); `mountPremiumPackages()` mounts each package's namespace behind its own gate. `<PremiumGate>`,
      `usePremiumFeature` and `usePremiumLimit` only decide what to render and **fail closed** while loading, on error,
      and outside the provider.
    - **Two route-gating modes.** `gate: 'license'` (default) closes a whole namespace with one gate;
      `gate: 'entitlements'` keeps it reachable so a free tier exists, at the cost of each paid route guarding itself.
    - **Lifecycle:** `onInstall`, `onUpgrade` (manifest version change), `onActivate`, `onDeactivate`, `onUninstall` —
      best-effort and idempotent by contract, because a paid add-on's bookkeeping must never take the host app down.
      Uninstall clears the install record and **never drops tables**.
    - **Operations:** `/api/premium/*` control plane (status, activate, remove, uninstall, re-check) with authorization
      injected by the host, plus a drop-in `<PremiumPackagesManager />` admin surface at **Admin → Growth → Premium
      packages**. License keys are never returned by any endpoint.
    - **An app with no Premium Packages is unaffected**: no routes, no middleware, no KV reads, no nav entries, no
      tables. Full guide in `docs/PREMIUM_PACKAGES.md`.

- **`@ottabase/webhooks` — the worked example.** A real paid add-on, not a stub: customer-registered HTTPS endpoints,
  HMAC-SHA256 deliveries signed over `<timestamp>.<body>` (so a receiver's tolerance window actually rejects replays),
  per-endpoint health, and a delivery log. Free tier is one endpoint with signed delivery and health; the demo "pro"
  license raises the ceiling to 25 and unlocks retained delivery history — exercising a limit gate, a feature gate, and
  a free tier that stays reachable when the license lapses. Destinations are validated on write (HTTPS only, no
  credentials, literal private/loopback/link-local refused) and redirects are never followed; the documented limitation
  is that a hostname _resolving_ to a private address cannot be caught without a resolver. Its demo keypair is published
  in the repo on purpose so the whole activation flow can be tried in minutes — with a loud note that a real vendor
  keeps the private key offline. Available at **Admin → Growth → Webhooks**.

- brand-engine v2 — full design-system fidelity. The token schema grew from "shadcn colors + 3 fonts +
  radius/shadows/motion" to a complete design-system vocabulary so radical design systems port 1:1 as theme JSON:
  `palette` (verbatim CSS color values incl. `color-mix()` derivation ramps — one brand knob retints the app live), open
  typography roles (`mono` + arbitrary roles like `label`/`ticker`), `typeScale` (every Tailwind `text-*` step becomes
  themeable, fluid `clamp()` included), radius scale (incl. `full` — set `2px` to ban pills), open shadow record (`none`
  allowed), `border`, open motion vocabulary (named durations/easings, configurable spring, `@keyframes` registry),
  `focus` (unified global focus-visible ring), `interaction` (hover/press physics), `links` (content-anchor contract
  incl. real `:visited`), `selection`, `scrollbar`, `native` (color-scheme/accent-color/caret), `zIndex` ladder,
  `textStyles` (generated `.ts-*` voice classes), `fontFaces` (self-hosted/variable fonts), `effects` (registry
  utilities + preset-portable raw theme CSS), `scopes` (token "rooms" — `[data-brand-scope]` re-binds semantic vars per
  subtree), and `surface` (body backdrop). All sparse: a theme that defines none of them renders pixel-identical to
  before (fallback-chain law).
- brand-engine: two complete 1:1 design-system ports as fidelity references. `themes/visited.json` — "Visited"
  (the90s.page): Netscape triad with pinned `:visited` purple, one-knob `--link` derivation, 7-step type ramp, 2px
  die-cut radius, zero shadows, dotted focus rect, membrane press physics, After Dark room, kicker/dateline/OSD voices.
  `themes/marquee.json` — "Marquee" (uppcoming): one Fauscia pigment deriving six live `color-mix()` tints (soft/wash
  re-derived per room), always-dark `screen` scope, Archivo width-axis voices (`.ts-stretch-wide`), Spline Sans Mono
  ticker role, size-stepped radius ladder, spring hover-lift/press-scale physics, brand-glow shadow slot, and
  ticket-stub notch + perforation effect utilities.
- ui-shadcn: universal theming hooks — `data-slot` on every primitive (+ `data-variant`/`data-size` on CVA components),
  `[data-decor]` effect-carrier spans on Button/Card, `BrandScope` room wrapper, and a Tier-2 `BrandComponentsProvider`
  registry for forks whose components need genuinely different DOM (`overrides={{ button: UppButton }}` —
  button/badge/card/input resolve overrides).
- otta-web worker: edge injection now also emits the generated `#brand-effects` stylesheet, the (sanitized) per-kit
  `#brand-custom-css` (killing the 300 ms client-only custom-CSS FOUC), and font `<link>` tags for every typography-role
  URL (kills brand-font FOUT).
- `@ottabase/ottarouter` package: zero-dependency Cloudflare Workers router with order-free precedence (static >
  `:param` > `*`, exact method > `ALL`), prefix-scoped onion middleware, gated sub-router mounts, and null-based
  fall-through for composing with custom routes, shortlinks, and static assets.
- otta-web: security-context membership lookups (org + group) are now cached behind a 5-minute KV read-through cache
  (`auth:usr:{id}:member-orgs` / `member-groups:*`, same TTL as the RBAC cache), replacing 2–4 D1 queries per
  authenticated request with KV reads. New `invalidateMembershipCache()` helper (`worker/lib/auth-utils.ts`) invalidates
  eagerly on every in-app mutation path: sign-in invite activation, admin member invite/update/remove, organization
  creation, and generic CRUD on `user_groups`/`user_group_members`. KV failures fall back to direct D1 — caching never
  weakens membership enforcement. See docs/CACHE_KEYS.md.
- brand-engine / otta-web: edge→client brand config hydration handoff — the Cloudflare Worker now injects the full
  resolved brand config as a JSON `<script type="application/json">` tag (`buildInitialConfigScriptTag`) alongside the
  existing critical CSS, and `BrandProvider` hydrates from it instead of re-fetching `/api/brand` on mount. Removes a
  redundant round-trip and, more importantly, guarantees the client can never resolve a config that disagrees with what
  the edge already painted.

### Changed (Unreleased)

- brand-engine: the three drifting resolvers (`resolveTheme`, `brandKitToTheme`, `buildPreviewTheme`) now share one
  per-category core (`resolve-core.ts`). Fixes latent bugs: flat `motion.disableAnimations` was silently dropped by the
  kit pipeline; color `aliases` were dead in the kit pipeline (now active everywhere); `expandPresetToTokens` silently
  destroyed unknown token categories on admin save (now passes through `TOKEN_CATEGORY_KEYS`).
- brand-engine / otta-web: client theme application switched from inline CSS vars on `<html>` to replacing the same
  `<style id="brand-critical">`/`#brand-effects` elements the edge injects (`applyBrandTheme(light, dark)`), so
  dark-mode/room switching is pure CSS cascade and theme CSS never fights inline-style specificity. `BrandConfig` gains
  `themeLight`/`themeDark`; kit `defaultColorScheme` now drives next-themes' default. The zero-FOUC handoff contract
  (client derivation must be byte-identical to the edge-painted critical CSS, so first-load application is a no-op — no
  re-fetch, no base-theme-then-retheme flash) is locked by `apps/otta-web/src/__tests__/brand-theme-parity.test.ts`. The
  edge-injected critical style tag is now sanitized (`sanitizeCssForStyleTag`) like effects/custom CSS, since v2 token
  values (palette, shadows) are admin-authored free-form strings.
- ui-tailwind preset: `text-*` sizes, `rounded-*` (incl. `rounded-full`), `border` width, bare `shadow`, `font-mono`,
  named z-index steps, and press/spring motion utilities are now token-backed with pixel-identical fallbacks; dead
  `brand.{50,500,700}` hex ramp removed; `caret-blink` keyframes added.
- ui-shadcn: Tailwind v4-only syntax (emitting no CSS under the workspace's v3.4 — `w-(--var)`, `in-data-*`,
  `has-data-*`, trailing `!` importants) codemodded to working v3 equivalents across ~20 components; per-component
  focus-ring recipes replaced by one global token-driven `:focus-visible` rule; interactive components use bare
  `transition` so press/hover physics tokens animate; overlay scrims use the new `--overlay` token; toaster's raw
  green/red/yellow/blue palette replaced with semantic status tokens.
- spotlight, ui-components, ui-base, ui-code-highlight: token-blind hardcoded colors migrated to design tokens
  (ui-code-highlight gains a `--syntax-*` token set defaulting to the current GitHub palette).
- otta-web worker routing migrated from the hand-rolled `resolveApiRoute` if/regex chain to declarative
  `@ottabase/ottarouter` registrations (`worker/routes/router.ts`); route handlers, endpoint paths, and the
  `ottabase/config.routes.ts` custom-route contract are unchanged.
- otta-web bootstrap gate: `resolvePlatformState` now has a READY fast path — per-isolate memo (60s soft TTL) plus a
  KV=READY early return — eliminating the serialized KV read + D1 probe every request (including asset fetches)
  previously paid. State writers drop the memo on any transition away from READY; a re-init on a live deployment should
  expect up to ~2 minutes of stale READY traffic from remote isolates (memo TTL + KV propagation). The preemptive
  KV=READY+dead-D1 panic/maintenance mode was removed as part of this: `PlatformStateResult.panic` is currently always
  `false` and D1 failures surface in the actual queries.
- otta-web worker bundle is now minified with source maps uploaded (`minify` + `upload_source_maps` in wrangler.jsonc):
  upload size 3604→1742 KiB raw, 684→478 KiB gzip.
- otta-web frontend: removed the `mantine` manual chunk from `vite.config.ts` — it was `modulepreload`ed into every page
  (~55 KB gzip fetched+executed on first paint) although Mantine is only used by the lazy `/demo/mantine` route.
  First-load JS drops from ~330 to ~297 KB gzip; Mantine now lives entirely inside the demo route chunk.
- brand-engine: worker HTML injection now resolves the brand config once per request — new `resolveConfigFromFull`
  derives path-scoped light/dark themes (route token overrides included) from an already-resolved full config, pure CPU
  with no extra KV/D1 access, replacing a prior two-call pattern that doubled KV reads on every hard navigation.
- otta-web: brand-config `appId` resolution for edge HTML injection now sources from the worker's own configured app id
  (matching the client's static `APP_ID`) instead of a `?appId=`/`X-App-Id` request hint, which a normal document
  navigation never carries anyway; the injected payload also carries that `appId` so a deployment-time `APP_ID` env
  override can't cause a later `refresh()`/fetch to swap in a different app's brand mid-session.
- otta-web: HTML responses carrying injected brand config now set `Cache-Control: no-store` and drop
  `ETag`/`Last-Modified` — previously the injected response reused the static asset's original validators, so a browser
  could 304-revalidate and keep serving a stale embedded theme indefinitely after an admin brand-kit update.
- brand-engine: deleted the now-unused `resolveBrandConfig` persistence function (superseded by
  `resolveFullBrandConfig` + `resolveConfigFromFull`); `warmBrandCache`'s `skipCache` option renamed to `skipCacheRead`
  and the post-invalidation re-warm now actually writes the freshly resolved config back to KV (previously the same flag
  skipped the write too, making the "warm" a no-op).

### Fixed (Unreleased)

- otta-web: creating an organization no longer leaves the creator unable to use it (the security-context cache populated
  earlier in the same request is now invalidated after the owner membership is created).
- otta-web: fixed a document-corruption bug in brand HTML injection where tenant-authored brand text (tagline,
  `customCss`) containing `$'`, `` $` ``, or `$$` could be expanded by `String.replace`'s special replacement-pattern
  handling, splicing arbitrary trailing document content into `<head>`; the injector now uses a replacer function.
- brand-engine: fixed the `.dark` critical CSS silently falling back to the light palette on KV cache hits — the
  resolved dark theme was dropped by the cache-hit code path, so dark-mode users on a warm cache first-painted the light
  palette until client-side hydration corrected it.
- otta-web: Premium Package pages (Webhooks, Vault, and every Ottabase Pro page) showed their empty state and loaded
  nothing. A package compiled from its own source resolved `@ottabase/premium/react` to `dist` while the app's pages
  used the source copy: two React contexts, so the provider's `mounted` never reached the package's hooks and every
  query stayed disabled, with no error. `vite.config.ts` now aliases the specifier for every importer, and
  `premium-single-instance.test.ts` fails if any importer resolves to a second copy.
- otta-web: `wrangler.jsonc` now registers the Worker as the consumer of its queue, in the top level and every
  environment. A producer binding alone never ran the `queue()` handler, so queued jobs (events with `via: 'queue'`,
  Beacon incident mail) were accepted and never processed. `cf-app.test.ts` requires every scope that produces to a
  queue to consume it.

### Security (Unreleased)

- **Backups and private files could be downloaded by anyone.** `GET /api/upload/file/*` served any key in the one
  bucket, including Vault's nightly NDJSON backups of every table under guessable names (a timestamp and four hex
  characters), and `media.isPublic` was never enforced. Backups now live in a bucket no route reads, private files in a
  bucket served only after an audience check or a signed token, and the public route reads only the public bucket.
- Uploads are typed by their content, never by the browser's claim, and photos lose their EXIF and XMP (phone GPS)
  before they are stored.
- `@ottabase/ottaorm` RLS: an org-scoped operation whose `SecurityContext` has no resolved `memberOrganizationIds` is
  now **denied** (it used to skip the cross-tenant check as "membership unknown"). The `organizations` policy likewise
  drops its `ownerId` fallback for an unresolved list. A context builder that forgets to resolve membership fails loudly
  instead of running unscoped; server code that derives an org itself (a comment inherits its post's org) states so by
  adding that org to a local copy of the list.
- `@ottabase/auth`: OAuth provider tokens (access, refresh, id token, expiry, scope) are no longer persisted. The
  `accounts` table is an identity link (`provider` + `providerAccountId` → user); the tokens were plaintext columns that
  nothing read back. The Google preset no longer requests offline access or forces the consent screen, so returning
  Google users sign in with one click.
- otta-web: all in-app membership mutations (admin routes, sign-in invite activation, org creation, generic CRUD on
  group memberships) eagerly invalidate the new membership cache so revocations take effect on the next request; only
  mutations made outside the app (custom code, direct D1 edits) fall back to the 300s TTL plus KV eventual consistency
  (~6 minutes worst case cross-colo) as the bound on retained access.
- otta-web: brand config JSON embedded inline in HTML (the new hydration handoff) is escaped for `<`, `>`, `&`, and
  U+2028/U+2029 before embedding, so tenant-controlled brand text cannot prematurely close the `<script>` tag or
  otherwise break out of the JSON payload.

## [1.0.0] - 2026-04-06

### Added

- Initial public open-source release of the Ottabase monorepo.
- Edge-native SaaS framework architecture for Cloudflare Workers.
- Primary TanStack Router + Vite + Workers app template.
- Next.js homepage template app for marketing and landing pages.
- OttaORM fat-model system with model-driven CRUD and relationship patterns.
- Multi-tenant foundations with RBAC and row-level security support.
- Auto-migration workflow with schema collection from core, app, and enabled packages.
- Broad package ecosystem covering auth, queueing, realtime, analytics, docs, forms, UI, blog/CMS, and utilities.

### Changed

- Established repository-wide OSS governance baseline (license, contribution, conduct, and security policy).

### Notes

- Pre-release history prior to this date reflects internal development and is intentionally summarized as part of this
  initial public release.
- Going forward, `Unreleased` and version sections should capture externally relevant changes only.
