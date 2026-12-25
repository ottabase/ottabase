# Blog Studio

Which theme a blog wears, which plugins run and which languages it speaks are rows in the database, so an admin changes
them without a deploy. The browser loads them and applies them to the registries that
[hooks, themes and plugins](./HOOKS_THEMES_PLUGINS.md) describes.

## Where it is kept

| Model              | One row for           | Holds                                                                         |
| ------------------ | --------------------- | ----------------------------------------------------------------------------- |
| `OttablogTheme`    | Each theme of an app  | `isActive` (one at most), `config` with its classes, `tokens` for its colours |
| `OttablogPlugin`   | Each plugin of an app | `enabled`, and `config` with its settings                                     |
| `OttablogSettings` | The blog              | The default language, the languages it offers, and the fallback               |

`config` and `tokens` are JSON in a text column. A damaged value reads as `null` and is logged once, without the value.
The other rows of the query still count. A database or permission error is not hidden: the call fails.

## On the server

```ts
import { StudioManager } from '@ottabase/ottablog';

const state = await StudioManager.getState(appId);
// { activeThemeId, themes, plugins }
```

`StudioManager.initialize(appId)` puts the same state into the registries of the Worker. It switches plugins on by their
id and does not read their settings: the browser does that when it builds them.

## Multilingual publishing

Studio also owns the blog language policy. `OttablogSettings` stores the default language, the supported BCP-47 language
catalog, and whether public requests fall back to the default language. The Languages card on the admin content settings
page validates codes, labels, duplicates, and the default-language selection.

The post editor exposes the canonical language in Settings. Existing posts expose a Languages tab with a separate rich
editor for each enabled non-canonical language. Authors can save draft, published, scheduled, or archived translations;
publishing still requires the normal right to publish (`posts:publish` in org mode, a platform administrator in platform
mode). A translation has its own title, slug, excerpt, body, photo/blurb text, hero/SEO metadata, and schedule. Shared
structural fields are inherited from the canonical post when omitted, so translating a photo journal does not remove its
gallery. Duplicate slugs are returned as validation conflicts. Deleting a translation never deletes the canonical post;
deleting a post removes its dependent translations.

Public routes accept `?lang=` or weighted `Accept-Language` ranges. A published translation is selected only when its
language is enabled; otherwise the configured fallback returns the canonical version. Localized list search includes
translated fields and rich text. Public payloads expose `availableLanguages` and `baseSlug` so a theme can render a
language switcher safely. RSS uses localized publication dates, and sitemap output uses each post's canonical language,
excludes disabled translations, and is capped at the protocol's 50,000 URLs per file; larger sites should publish the
sitemap index endpoint so every paginated file is discoverable.

Language endpoints:

- `GET/POST /api/blog/studio/languages` — read the blog policy, or update it (admin).
- `GET /api/blog/posts/{postId}/translations` — list translations (content editor).
- `POST /api/blog/posts/{postId}/translations` — create a translation.
- `PATCH/DELETE /api/blog/posts/{postId}/translations/{language}` — update or remove one translation.

## API (worker)

| Method | Path                              | Body                                                          | Action                                                                                                        |
| ------ | --------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/blog/studio/state`          | -                                                             | `StudioManager.getState(appId)`; optionally seed default theme + plugin rows if empty.                        |
| POST   | `/api/blog/studio/theme/activate` | `{ themeId }`                                                 | Find or create theme row, `theme.activate({ appId })`.                                                        |
| POST   | `/api/blog/studio/theme/tokens`   | `{ themeId, tokens }`                                         | Set the theme's own brand tokens (`{ light, dark }`), or `null` to drop them. 404 before the theme has a row. |
| GET    | `/api/blog/studio/languages`      | -                                                             | The language policy. Everyone may read it.                                                                    |
| POST   | `/api/blog/studio/languages`      | `{ defaultLanguage, supportedLanguages, fallbackToDefault? }` | Change the language policy.                                                                                   |
| POST   | `/api/blog/studio/plugin/enable`  | `{ pluginId, enabled }`                                       | Find or create plugin row, set `enabled`, save.                                                               |
| POST   | `/api/blog/studio/plugin/config`  | `{ pluginId, config }`                                        | `pluginRow.updateConfig(config)`.                                                                             |

## Client init

The set-up starts with the first page that draws a post, not with the app: it brings the renderer, its styles and one
request with it. In otta-web a page calls `useBlogStudio()`.

1. **Register the themes** with `initOttablog()`.
2. **Fetch the state** from `GET /api/blog/studio/state`. Callers at the same moment share one request.
3. **Apply it**: `setActiveTheme(activeThemeId)`, then every enabled plugin with the settings stored for it. A plugin
   that is off is never registered, so nothing of it can show.
4. **Set `isReady`** and key `BlogRenderer` on it, so posts are drawn again with the registries in place.

```ts
const state = await api('/api/blog/studio/state');
if (state.activeThemeId) setActiveTheme(state.activeThemeId);
for (const p of state.plugins.filter((x) => x.enabled)) {
    if (p.pluginId === 'content-injector-plugin') {
        // Registered again with the stored settings
        if (hasPlugin(p.pluginId)) await deactivatePlugin(p.pluginId);
        registerPlugin(createContentInjectorPlugin(p.config ?? {}));
    }
    await activatePlugin(p.pluginId);
}
```

## Admin UI

- **Blog Studio** page: list themes (Activate) and plugins (Enable/Enabled + Configure for Content Injector).
- **Content Studio**: the content list includes a quick blurb composer; opening a blurb uses the focused short-form
  editor rather than mounting OttaEditor. Photo journals use a dedicated photo-first editor backed by the existing media
  library, with multi-select/upload, cover ordering, captions, alt text, place/date metadata, tags, scheduling,
  highlighting, and a live collage preview. Neither focused editor mounts OttaEditor.
- State is loaded with **React Query** (`GET /api/blog/studio/state`) so multiple consumers share one request and Strict
  Mode does not double-fetch.
- Enable/disable only on the row; no “enabled” in config modal.
- Config modal: Content, Position, Content types, Priority → `POST /api/blog/studio/plugin/config`.

## Content Injector – security (XSS)

Content is rendered as HTML in EditorJS paragraph blocks. Only allow input from trusted admins, or sanitize HTML (e.g.
DOMPurify) in the admin UI before saving to prevent XSS.

## Content Injector config (JSON)

| Key            | Type                               | Description                          |
| -------------- | ---------------------------------- | ------------------------------------ |
| `content`      | string                             | HTML to inject.                      |
| `position`     | `'beginning' \| 'end' \| 'random'` | Where to inject.                     |
| `contentTypes` | string[]                           | Filter by content type; empty = all. |
| `priority`     | number                             | Hook priority.                       |

## Adding a new theme

1. Implement `Theme` (metadata + renderers). See `themes/default.tsx`.
2. Register at init: `registerTheme(myTheme)`.
3. Ensure a row exists so Studio lists it: seed in `GET /api/blog/studio/state` (e.g. create rows for `getAllThemes()`)
   or let `POST theme/activate` find-or-create by `themeId`.

```ts
const myTheme = {
    metadata: { id: 'my-theme', name: 'My Theme' },
    renderers: { renderContent: (post, props) => <div>...</div> },
};
registerTheme(myTheme);
```

## Adding a new plugin

1. Implement `Plugin` (metadata + hooks). See `plugins/content-injector-plugin.tsx`.
2. Register at init: `registerPlugin(myPlugin)` or create from config then register + activate.
3. Ensure a row exists: seed in `GET /api/blog/studio/state` or let `POST plugin/enable` find-or-create.
4. Optional config: store in `OttablogPlugin.config`; in client apply state, build options from `row.config`, create
   plugin, register, activate; add Configure modal in admin and `POST /api/blog/studio/plugin/config`.

```ts
const plugin = {
    metadata: { id: 'my-plugin', name: 'My Plugin' },
    hooks: {
        [HOOKS['post.content.filter']]: [{ callback: async (content, post) => content, priority: 10 }],
    },
};
registerPlugin(plugin);
await activatePlugin('my-plugin');
```

## Exports

- **Studio**: `StudioManager`, `StudioState`, `StudioThemeState`, `StudioPluginState`.
- **Theme**: `registerTheme`, `setActiveTheme`, `getActiveTheme`, `getAllThemes`, `getTheme`, `hasTheme`.
- **Plugin**: `registerPlugin`, `getPlugin`, `getAllPlugins`, `activatePlugin`, `deactivatePlugin`, `isPluginActive`,
  `getActivePlugins`, `hasPlugin`.
- **Content Injector**: `createContentInjectorPlugin`, `contentInjectorPlugin` (`.begin()`, `.end()`, `.random()`),
  `updateContentInjectorPluginConfig`.
