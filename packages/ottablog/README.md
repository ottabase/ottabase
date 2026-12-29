# @ottabase/ottablog

This package is the blog and content engine of an Ottabase app: articles, short thoughts, photo journals, release notes
and docs, with tags, series, languages, scheduling, themes, RSS and a sitemap. Reach for it when your app publishes
anything people read. It brings the models, the HTTP routes and the React components, and the web app brings the pages.

The web app and the `blog` preset have it already. For another app:

```bash
pnpm otta add ottablog my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) adds the dependency, the line in the package list and the tables.
Then [run the migrations](../kernel/README.md#install-packages-in-an-app). To render posts there, also add
`@ottabase/ottarenderer` and `@ottabase/medialibrary`.

| Import                          | What it holds                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------- |
| `@ottabase/ottablog`            | Models, tables, validation, theme and plugin registries. No rendered components |
| `@ottabase/ottablog/renderer`   | `BlogRenderer`, the cards and the two built-in themes                           |
| `@ottabase/ottablog/router`     | The HTTP routes                                                                 |
| `@ottabase/ottablog/seo`        | Meta tags for a post, built in the Worker                                       |
| `@ottabase/ottablog/share`      | `ShareButton`: copy link, X, Facebook, LinkedIn, email                          |
| `@ottabase/ottablog/pagination` | `BlogPagination`                                                                |

[Blog Studio](./STUDIO.md) covers themes and plugins kept in the database, and
[Hooks, themes and plugins](./HOOKS_THEMES_PLUGINS.md) covers writing your own.

## Publish a post from code

```typescript
import { Post } from '@ottabase/ottablog';

const post = await Post.create({
    title: 'Hello, world',
    slug: 'hello-world',
    excerpt: 'Why we built this.',
    content: { blocks: [{ type: 'paragraph', data: { text: 'The first paragraph.' } }] },
    status: 'published',
    appId,
    organizationId,
    authorId: userId,
});

const latest = await Post.published({ appId, limit: 10 });
```

Take `appId`, `organizationId` and `userId` from the request's verified context, never from what the caller sent.

People write in the admin area, at `/admin/content/blog`. The public pages are at `/blog`.

## Choose one blog or one per organization

Set `features.ottablog.mode` in `ottabase/ottabase.config.ts` before you publish anything. It decides which indexes and
policies the tables get, so there is no environment variable for it.

| Mode                 | What you get                                          | Who may publish                                                   |
| -------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| `platform` (default) | One blog for the app. A slug is unique in the app     | Platform administrators only                                      |
| `org`                | A blog per organization. A slug is unique in each one | `posts:publish` in that organization, or a platform administrator |

`mayPublishInMode(securityContext, mode)` is that rule. Every way of writing a post uses it, for `published` and
`scheduled` alike.

## Content types

| `contentType`                  | What it is                                                     | Made with                   |
| ------------------------------ | -------------------------------------------------------------- | --------------------------- |
| `blog`                         | An article. The default                                        | `Post.create()`             |
| `blurb`                        | A thought of 1 to 1,000 characters, shown whole in the list    | `Post.createBlurb()`        |
| `photo`                        | A photo journal of 1 to 60 photographs                         | `Post.createPhotoJournal()` |
| `changelog`                    | A release note. Kept out of the blog's lists, feed and sitemap | `Post.create()`             |
| `news`, `docs`, `announcement` | Articles under another name                                    | `Post.create()`             |

The column is plain text, so an old build can meet a type it does not know. Show it with `contentTypeLabel(value)`.

### Thoughts

```typescript
import { Post } from '@ottabase/ottablog';

const thought = await Post.createBlurb('Watched it again. The ending lands differently now.', {
    status: 'published',
    appId,
    organizationId,
    userId,
});
await thought.updateBlurb('Watched it a third time.');
```

A thought is plain text with line breaks and links. The model writes its title, slug and excerpt. It has no hero image,
series, rich body or password.

### Photo journals

```typescript
import { Post } from '@ottabase/ottablog';

const journal = await Post.createPhotoJournal(
    [
        {
            id: 'frame-1',
            image: { key: 'my-app/media/0123456789abcdef0123456789abcdef.jpg', width: 1800, height: 1200 },
            alt: 'Lanterns reflected in a wet lane',
            caption: 'After the last train',
            location: 'Kyoto, Japan',
            takenAt: Date.parse('2026-05-12'),
        },
    ],
    { title: 'Kyoto, in the rain', note: 'The streets emptied before blue hour.', status: 'published', appId },
);
```

- The first photograph is the cover. The model derives the hero image, excerpt and link preview from it.
- A title has 3 to 180 characters. Without one, the model takes the first photograph's title or caption, or a date.
- The list shows a strip of frames. The post's own page shows every frame uncropped and opens them in a lightbox.

### The same post elsewhere

`crossposts` links the copies of a post on Instagram, X or Facebook, or names the place it came from.

```typescript
import { Post } from '@ottabase/ottablog';

await Post.createBlurb('Posted in two places.', {
    crossposts: [
        { url: 'https://www.instagram.com/p/abc', origin: true }, // it started there
        'https://x.com/me/status/1', // a copy
    ],
});
```

The page then says "originally on instagram.com" and "also on x.com". A post takes up to 10 links, and one of them may
be the origin. On an update, leave `crossposts` out to keep them, or send `[]` to clear them.

## Images

Every image is either a stored file (`{ key, width, height, variants }`, from
[`@ottabase/ottaupload`](../ottaupload/README.md)) or an outside address as a string. A stored file's address is built
when the page is drawn, so you can move your files to another domain without touching a post.

```tsx
import type { HeroImage } from '@ottabase/ottablog';
import { safeImageProps } from '@ottabase/utils/sanitize';

export function Hero({ hero }: { hero: HeroImage }) {
    const image = safeImageProps(hero.image, '(min-width: 48rem) 46rem, 100vw');
    return image ? <img {...image} alt={hero.alt ?? ''} loading="lazy" /> : null;
}
```

`heroImage` also takes `alt`, `caption`, `maxHeight` and `focalPoint`. Link previews and the RSS feed use the original
file, because some readers refuse WebP.

## Show posts

```tsx
import { type BlogPostData } from '@ottabase/ottablog';
import { BlogExcerptCard, BlogRenderer, initOttablog } from '@ottabase/ottablog/renderer';

initOttablog(); // once, at start: registers the built-in themes

export function PostPage({ post }: { post: BlogPostData }) {
    return <BlogRenderer post={post} onAuthorClick={(id) => window.location.assign(`/blog/author/${id}`)} />;
}

export function PostList({ posts }: { posts: BlogPostData[] }) {
    return posts.map((post) => <BlogExcerptCard key={post.id} post={post} href={`/blog/${post.slug}`} />);
}
```

`BlogRenderer` handles every content type. It draws title, byline, crossposts, hero image, content, footnotes and
series. Switch parts off with `showTitle`, `showMetadata`, `showHeroImage`, `showFootnotes` and `showSeries`, and switch
the excerpt on with `showExcerpt`. Other props: `themeId`, `className`, `contentClassName`, `formatDate`,
`renderHeader`, `renderFooter`, `renderSeriesNav`.

### Change how it looks

1. **With tokens.** The styles follow the app's theme. `--otta-measure` (default `38rem`) is the width of the text, and
   `--otta-bleed` how far the hero image may pass it on each side.
2. **With your own CSS.** Aim at these classes: `.blog-article` (with `__title`, `__lead`, `__body`), `.blog-byline`,
   `.blog-hero`, `.blog-entry` for a post in a list, `.blog-note` and `.blog-thought` for thoughts, `.blog-strip` and
   `.blog-journal` for journals, `.blog-crossposts`.
3. **With a theme.** Replace only the parts you want. The rest falls back to the default.

```tsx
import { registerTheme, setActiveTheme, type Theme } from '@ottabase/ottablog';

const plain: Theme = {
    metadata: { id: 'plain', name: 'Plain', version: '1.0.0' },
    renderers: {
        renderTitle: (post) => <h1 className="text-4xl font-semibold">{post.title}</h1>,
        renderCard: (post, props) => (
            <article>
                <h2>{post.title}</h2>
                {props.showExcerpt && post.excerpt ? <p>{post.excerpt}</p> : null}
            </article>
        ),
    },
    config: { classes: { archiveContainer: 'mx-auto max-w-3xl px-4 py-8' } },
};

registerTheme(plain);
setActiveTheme('plain');
```

The built-in themes are `default` and `minimal`.

### Give the blog its own colours

A theme can keep CSS variables in the database, which apply to the blog pages alone. An administrator of the blog saves
them with `POST /api/blog/studio/theme/tokens`:

```json
{
    "themeId": "default",
    "tokens": {
        "light": { "--primary": "oklch(0.55 0.16 30)" },
        "dark": { "--primary": "oklch(0.75 0.12 30)" }
    }
}
```

`blogThemeTokensToCss(tokens)` turns them into CSS for `[data-brand-scope="blog"]` and skips any name or value that is
not safe in a style tag. The web app adds that CSS to the page and wraps the blog in `<BrandScope name="blog">` from
[`@ottabase/ui`](../ui/README.md). A blog without tokens looks like the rest of the app.

## Write in several languages

A blog has one language policy, and each post one main language plus any number of translations. A translation has its
own title, slug, excerpt, body, search fields, status and schedule. What you leave out comes from the main post.

Set the policy at Admin, Content settings, or with `POST /api/blog/studio/languages`:

```json
{
    "defaultLanguage": "en",
    "supportedLanguages": [
        { "code": "en", "name": "English" },
        { "code": "fr", "name": "French", "nativeName": "Français" }
    ],
    "fallbackToDefault": true
}
```

- A reader gets the language of `?lang=fr`, else the best match of their browser. Without a published translation they
  get the main post, if `fallbackToDefault` is on.
- A translation's own slug opens it directly. Posts carry `availableLanguages`, `language` and `baseSlug` for a language
  menu.
- Feeds and the sitemap list each language, and leave out languages you have switched off.
- In `org` mode an organization uses the platform's policy until it saves its own.
- Creating a language twice is refused with 422. Use `PATCH` to change it.

## Schedule a post

Give a post `status: 'scheduled'` and a `publishAt` time. The package brings a scheduled task,
`ottablog:publish-scheduled`, that runs every minute and publishes the posts and translations that are due. Setup
creates it; in an app that was set up before, run `POST /api/ottaorm/init` once. Pause or re-time it in Admin,
Infrastructure, Scheduled tasks.

To publish from your own code, call `Post.publishScheduled()` and `PostTranslation.publishScheduled()` (up to 90 at a
time), or `POST /api/blog/publish-scheduled` with the cron secret.

## Protect a post

Set `isProtected` and a password in the editor. Public routes then leave out the body, footnotes, photographs, links and
custom data, and keep the title and excerpt for the lock screen. `POST /api/blog/posts/unlock` takes the password and
returns the post with an `unlockToken`, which is good for two hours. The web app limits the guesses and asks for a
Turnstile check.

Keep the token in memory and send it with a write that needs the post open. The web app wants it in the `X-Post-Unlock`
header for a comment, and checks it with
`verifyUnlockToken(secret, token, { postId, appId, organizationId, passwordHash })`. `passwordHash` is the post's stored
hash: the token is signed with it, so changing the post's password ends every unlock made with the old one, and readers
type the new password.

To share a draft, an editor asks for a preview link with `POST /api/blog/posts/preview-token`. It lasts 24 hours unless
you ask for another time, up to seven days.

## Work with the models

| Model                              | Table                               | What it stores                                  |
| ---------------------------------- | ----------------------------------- | ----------------------------------------------- |
| `Post`                             | `posts`                             | Every content type                              |
| `PostTranslation`                  | `post_translations`                 | A post in another language                      |
| `PostVersion`                      | `post_versions`                     | Earlier versions of a post                      |
| `PostTag`, `PostTagLink`           | `post_tags`, `post_tag_links`       | Tags with a colour, and which post has them     |
| `PostCategory`, `PostCategoryLink` | `categories`, `post_category_links` | A tree of categories, and which post is in them |
| `PostSeries`                       | `series`                            | Posts in an order                               |
| `OttablogTheme`                    | `ottablog_themes`                   | Themes, and which one is active                 |
| `OttablogPlugin`                   | `ottablog_plugins`                  | Plugins and their settings                      |
| `OttablogSettings`                 | `ottablog_settings`                 | The language policy                             |

They are [OttaORM](../ottaorm/README.md) models, so `find`, `where`, `query` and the rest work as they do anywhere.
`createOttablogPackage()` registers them all.

```typescript
import { Post, PostCategory, PostSeries, PostTag, PostTagLink } from '@ottabase/ottablog';

const post = await Post.findBySlug('hello-world', { appId });
const popular = await Post.popular({ appId, limit: 5 });
const related = await Post.related(postId, { appId, categoryIds, limit: 4 });
const parts = await Post.bySeries(seriesId, { status: 'published' });

const tag = await PostTag.create({ name: 'Travel', color: '#0f766e', appId });
await PostTagLink.linkTag(postId, tag.get('id'));
const tags = await post?.tags();
const author = await post?.author();

const topics = await PostCategory.roots({ appId });
const series = await PostSeries.list({ appId });
```

- A post can `publish()`, `unpublish()`, `archive()`, `toggleFeatured()` and `trackView()`. Views are counted only when
  you call `trackView()`, because each one is a database write.
- Tags, categories and series make their own slug and add `-1`, `-2` when it is taken.
  `resolveUniqueSlug(Model, slug, scope)` does that for a model of your own.
- Tags and categories have a `type` (`post` by default), so you can keep a second set for other content in the same
  table.
- Lists leave out `content`, `footnotes` and `privateNotes`. Read one post with `find` or `findBySlug`, or pass
  `{ withDeferred: true }`.
- `maxVersionsToKeep` (1 to 10) limits the versions of a post. Empty keeps all.

### Fields worth knowing

| Field                                  | What it is for                                                                                        |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `publishAt`, `publishedAt`, `postedAt` | When it should go live, the date readers see, and when it did go live                                 |
| `originalDate`                         | When it was written, if that differs: a fuzzy date from [`@ottabase/ottadate`](../ottadate/README.md) |
| `seoMeta`                              | `title`, `description`, `keywords`, `canonicalUrl`, `ogImage`, `noIndex`, `noFollow` and more         |
| `privateNotes`                         | For the author. Never in a public response                                                            |
| `meta`                                 | Your own data, for a theme or a plugin. The blog does not read it                                     |
| `isFeatured`, `allowComments`          | Pin to the top, and open for comments                                                                 |

### What a write must satisfy

The model checks every write, wherever it comes from. A failure answers 400, or 422 through `/api/ottaorm`.

| Field        | Rule                                                                        |
| ------------ | --------------------------------------------------------------------------- |
| `title`      | 3 to 200 characters                                                         |
| `content`    | An Editor.js document with `blocks`, at most 512 KB                         |
| `blurbText`  | 1 to 1,000 characters                                                       |
| `photoAlbum` | 1 to 60 photographs, each with its own `id` and image, at most 512 KB       |
| `photoNote`  | At most 2,000 characters                                                    |
| `crossposts` | At most 10 web addresses, one of them the origin                            |
| Image fields | A stored file, a web address or a path in the app, at most 4,096 characters |

A photo journal must have an album and a thought its text, and no other type may have either.

## HTTP routes

All of them are under `/api/blog`. The public ones answer for the app they are asked in, and in `org` mode for the
organization of the address.

| Public route                                                                    | What it returns                                                         |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET /posts`                                                                    | A page of posts, with tags, categories, series and author               |
| `GET /posts/by-slug/:slug`                                                      | One post. `?preview=` opens a draft                                     |
| `GET /posts/:id/related`                                                        | Posts from the same categories, then of the same type. `limit` up to 10 |
| `GET /tags/by-slug/:slug`, `/categories/by-slug/:slug`, `/series/by-slug/:slug` | What an archive page needs                                              |
| `GET /authors/:id`                                                              | Name and picture, only for someone with a published post                |
| `GET /rss`                                                                      | RSS 2.0. `title`, `description`, `contentType`, `limit` (25, up to 100) |
| `GET /sitemap.xml`, `/sitemap-index.xml`                                        | The sitemap, and its index for a large blog                             |
| `POST /posts/unlock`                                                            | A protected post, for its password                                      |

`GET /posts` takes `page`, `perPage` (15, up to 50), `contentType`, `categoryId`, `tagId`, `seriesId`, `authorId`,
`search`, `year`, `month`, `lang`, `orderBy` and `orderDirection`. A number out of range becomes the default. `orderBy`
is `publishedAt`, `createdAt`, `updatedAt`, `title`, `viewCount` or `seriesOrder`; any other name sorts by
`publishedAt`. `search` finds a protected post by its title, slug and excerpt only, in every language. Private notes and
email addresses are never in a public response.

| Signed-in route                                                        | Needs                                                        |
| ---------------------------------------------------------------------- | ------------------------------------------------------------ |
| `POST /blurbs`, `/photo-journals`                                      | `posts:create`                                               |
| `PATCH /blurbs/:id`, `/photo-journals/:id`                             | `posts:update`                                               |
| `GET`, `POST /posts/:id/translations`, `PATCH`, `DELETE .../:language` | `posts:update`                                               |
| `GET /export`, `POST /import`                                          | `posts:update`, `posts:create`                               |
| `POST /posts/preview-token`                                            | An editor of that post                                       |
| `/studio/*`                                                            | An administrator of that blog. `GET /studio/state` is public |
| `POST /publish-scheduled`                                              | The cron secret                                              |
| `POST /seed-demo`                                                      | A platform administrator, and demo posts supplied by the app |

Articles are written through the model API, `/api/ottaorm/posts`. Publishing needs the right to publish on top of these.

### Mount them in another Worker

```typescript
import { verifyPassword } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { createBlogRouter } from '@ottabase/ottablog/router';
import { registerConnection } from '@ottabase/ottaorm';

interface Env {
    OBCF_D1: D1Database;
    CRON_SECRET: string;
}

export const blog = createBlogRouter<Env>({
    connect: (env) => {
        registerConnection('default', createD1Driver(env.OBCF_D1));
        return null; // or a Response, to stop here
    },
    defaultAppId: () => 'my-app',
    requireAdmin: (ctx) => requirePlatformAdmin(ctx), // it also guards /seed-demo
    checkCronAuth: (request, env) => request.headers.get('x-cron-secret') === env.CRON_SECRET,
    verifyPassword,
});
```

The routes for thoughts and journals work only when you also pass `requireContentEditor`, and preview links only with
`previewTokenSecret`. An app with rules about organizations, such as a two-factor policy, should pass `canManagePost`
and `organizationHoldsCallerBack`, or a preview link skips them. To wrap a handler, use `createBlogHandlers(config)` and
`buildBlogRouter(handlers, { makeContext })`.

## Search engines and link previews

`@ottabase/ottablog/seo` writes the tags in the Worker, so a crawler sees them without running JavaScript.

```typescript
import { buildPostSeoTags, extractBlogSlugFromPath, replaceDocumentTitle } from '@ottabase/ottablog/seo';
```

`extractBlogSlugFromPath` recognises a post's address, `buildPostSeoTags` returns the description, canonical link, Open
Graph tags and structured data, and `replaceDocumentTitle` swaps the title. The web app does this in
`worker/lib/blog-seo-inject.ts`.

## Import and export

The admin content list has an Export and an Import button.

Export downloads every post you may read, drafts and private notes included, as one JSON file. Tags, categories and
series travel by name, and images as full addresses. Translations, versions, comments, view counts and passwords stay
behind.

Import takes that file, or Markdown files from Jekyll, Hugo, Astro, Eleventy or Ghost. From the front matter it reads
`title`, `slug`, `date`, `tags`, `categories`, `description`, `cover_image`, `series`, `lang` and `draft`.

- A post whose slug exists is skipped, so you can run the same import again.
- `publishedAt` is kept. Without the right to publish, posts arrive as drafts.
- A protected post arrives as an unprotected draft, because the password is not in the file.
- A new tag, category or series is made only for someone who may add to that list. Otherwise the post comes without it,
  and the answer says so.
- HTML in Markdown is escaped, and tables arrive as plain text.

The browser sends 10 posts at a time. `parseMarkdownPost` and `markdownToEditorJs` do the conversion, for a script of
your own.

## Fill a new site with examples

Pass `demoPosts` to `createBlogRouter` and `POST /api/blog/seed-demo` adds the ones that are missing. It never changes a
post that exists, so you can run it again. A demo post has the shape of a post in an import file: any content type, with
tags, categories and a series by name. Use outside image addresses, because a new site has no uploads. Without
`demoPosts` the route answers 404. The web app's own set is in `worker/fixtures/demo-blog-content.ts`.

## Pages in the web app

| Address                                                         | What it shows                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------ |
| `/blog`, `/blog/$slug`                                          | The list, and a post                                         |
| `/blog/tag/$slug`, `/blog/category/$slug`, `/blog/series/$slug` | Archives                                                     |
| `/blog/author/$authorId`, `/blog/archive/$year/$month`          | Archives by author and by date                               |
| `/admin/content/blog`                                           | Every post, a quick composer for thoughts, import and export |
| `/admin/content/blog/tags`, `/categories`, `/series`            | The lists posts are sorted into                              |
| `/admin/content/blog/settings`                                  | Theme, plugins, languages and demo content                   |

## Limits

- Search is a text match of at most 48 bytes, not a full-text index. It looks through titles, slugs, excerpts, thoughts
  and journal notes. The body is searched in translations only.
- Deleting a post removes its translations through the model. A raw SQL delete does not.
- A tag, category or series list belongs to the whole app in `platform` mode. Changing one is for administrators.
