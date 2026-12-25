# Hooks, themes and plugins

Three ways to change how posts look and read, from the smallest to the largest:

- A **hook** changes one thing in a post just before it is drawn.
- A **plugin** is a set of hooks with a name, which an admin can switch on and off.
- A **theme** draws the parts of a post itself.

All three live in the browser's memory. [Blog Studio](./STUDIO.md) keeps the choice of theme and plugins in the
database.

## Hooks

A filter gets a value and returns it, changed or not. An action gets told that something happened.

```ts
import { addFilter, HOOKS, type BlogPostData } from '@ottabase/ottablog';

addFilter<string>(HOOKS['post.title.filter'], (title, post: BlogPostData) =>
    post.isFeatured ? `${title}, our pick` : title,
);
```

| Hook                           | Kind   | Gets                                | Runs for               |
| ------------------------------ | ------ | ----------------------------------- | ---------------------- |
| `post.title.filter`            | Filter | The title, the post                 | Articles               |
| `post.excerpt.filter`          | Filter | The excerpt, the post               | Articles               |
| `post.content.filter`          | Filter | The Editor.js document, the post    | Articles and journals  |
| `post.blurb.filter`            | Filter | The text, the post                  | Blurbs                 |
| `post.photoJournal.filter`     | Filter | The photos, the post                | Photo journals         |
| `post.render.before`, `after`  | Action | The post, the props of the renderer | Every kind             |
| `post.content.before`, `after` | Action | The post, the props of the renderer | Every kind with a body |

- Callbacks may be `async`. The post is drawn as it is first, and again once the filters are done.
- They run in order of priority, lowest first. The default is 10.
- One that throws is logged and skipped. The post is drawn with what came before it.
- `addFilter()` and `addAction()` return an id. `removeHook(hook, id)` takes it back.
- `after` runs when the post leaves the page, or is drawn anew.
- `HOOKS` has more names than this table, such as `post.card.before`. Nothing in the package calls those.
- `disableHooks` on `BlogRenderer` draws a post without any of them.

## Plugins

```ts
import { activatePlugin, HOOKS, registerPlugin, type EditorJSData, type Plugin } from '@ottabase/ottablog';

const signOff: Plugin = {
    metadata: { id: 'sign-off', name: 'Sign-off', description: 'One line under every article' },
    hooks: {
        [HOOKS['post.content.filter']]: [
            {
                callback: (content: EditorJSData | null) => ({
                    ...content,
                    blocks: [...(content?.blocks ?? []), { type: 'paragraph', data: { text: 'Written in Porto.' } }],
                }),
            },
        ],
    },
};

registerPlugin(signOff);
await activatePlugin('sign-off');
```

Registering puts a plugin on the list and does nothing else. Activating adds its hooks, and `deactivatePlugin()` removes
them. `lifecycle.onActivate` and `lifecycle.onDeactivate` run at those moments.

### The one that comes with it

`createContentInjectorPlugin({ content, position, contentTypes, priority })` adds a paragraph to posts: at the
`beginning`, at the `end`, or in a `random` place that stays the same for each post. An empty `contentTypes` means every
kind.

> [!WARNING]
>
> The text is used as HTML inside a paragraph. Take it only from people you trust, or clean it before you store it.

## Themes

```tsx
import { registerTheme, setActiveTheme, type Theme } from '@ottabase/ottablog';

const letterpress: Theme = {
    metadata: { id: 'letterpress', name: 'Letterpress', description: 'Centred, with a wide margin' },
    config: { classes: { container: 'mx-auto max-w-prose text-center' } },
    renderers: {
        renderTitle: (post) => <h1 className="font-heading text-5xl">{post.title}</h1>,
    },
};

registerTheme(letterpress);
setActiveTheme('letterpress');
```

Draw only what is different. For the rest the default theme steps in, except for the header and the footer, which are
empty unless a theme fills them.

| Renderer                                     | Draws                                       |
| -------------------------------------------- | ------------------------------------------- |
| `renderHeader`, `renderFooter`               | Something of yours above and below the post |
| `renderHero`, `renderTitle`, `renderExcerpt` | The picture, the title, the first sentences |
| `renderMetadata`                             | Author, date and reading time               |
| `renderContent`, `renderFootnotes`           | The body and its notes                      |
| `renderSeries`                               | The way through a series                    |
| `renderCard`                                 | A post in a list                            |
| `renderBlurb`, `renderPhotoJournal`          | The two short kinds, alone and in a list    |

- A renderer gets the post, already filtered, and the props of `BlogRenderer`.
- One that throws is logged and draws nothing. The rest of the post stays.
- `config.classes` adds classes to a part without drawing it yourself.
- `themeId` on `BlogRenderer` draws one post in another theme.
- `default` and `minimal` come with the package. `initOttablog()` from `@ottabase/ottablog/renderer` registers both.
