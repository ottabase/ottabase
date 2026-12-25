# A blog-only site

This is a design study for something that is not built: a setting that would put the blog at the front of an Ottabase
app, with posts at the root of the domain. Read it if you want to build that. There is nothing here to switch on.

Today the blog lives under `/blog`, next to the app's other pages. To run it and write in it, see
[`@ottabase/ottablog`](../packages/ottablog/README.md).

The study dates from August 2026. The parts about today's code were checked again in December 2026.

## What is wanted

Some people will use Ottabase only to publish, at an address like `blog.example.com`. A visitor there should see:

- The list of posts as the home page
- Posts at `/my-post`, without `/blog` in front
- None of the template's other pages: no demo, no docs, no sign-up pitch

Writers still sign in and use `/studio`, and owners still reach `/admin`. So this is about which pages the public sees.
It is not about removing packages: the blog needs accounts, files and the brand.

## The proposal

One new setting in `ottabase.config.ts`, read when the app is built:

```text
publicSurface: 'app'     the site as it is now, and the default
publicSurface: 'blog'    the blog at the root
```

Keep it apart from `features.ottablog.mode`, which exists and says whose blog it is: one for the app (`platform`), or
one for each organization (`org`). Where the blog appears and who owns it are different questions.

`'blog'` with the blog package switched off should fail the build with a clear message.

### The addresses

| Address                               | With `'blog'`                                 |
| ------------------------------------- | --------------------------------------------- |
| `/`                                   | The list of posts                             |
| `/:slug`                              | A post                                        |
| `/tag/:slug`, `/category/:slug`       | An archive. The same for series, author, date |
| `/rss.xml`, `/sitemap.xml`            | The feed and the sitemap                      |
| `/studio`, `/admin`, `/login`, `/api` | As now, but not in the public menu            |
| `/blog`, `/blog/:slug`                | A permanent redirect to the new address       |
| Any other page of the template        | A real 404                                    |

Do not send unknown addresses to the home page. Search engines treat that as an error dressed up as a page.

## What the code has already

- Every part of the public blog is behind `/api/blog`: posts, tags, categories, series, authors, feed and sitemap
- The Worker adds the title, the description, social tags and structured data to a post's page:
  `apps/otta-web/worker/lib/blog-seo-inject.ts`
- The blog has a theme of its own, inside the app's brand
- Layouts and menus can differ by path, so a blog can have a different header
- `/studio` is separate from the admin
- The home page already passes through the Worker (`"run_worker_first": ["/"]`)
- Short links live under `/s/`, or on a domain of their own, so they cannot collide with a post at the root

## What stands in the way

### The path is written in many places

About 25 files contain `/blog` as text: routes, links, the feed, the sitemap, previews, the theme and the page titles.
The first step is one small module that builds and reads every public address of the blog. With that in place the
setting is a value, not a condition in 25 files.

### A post's slug can hide a page

At the root, a post called `login` would compete with the sign-in page. Keep one list of reserved words, refuse them
when a post is saved, and let fixed routes win. The list includes `login`, `register`, `studio`, `admin`, `api`, `tag`,
`category`, `series`, `author`, `archive`, `s`, `embed`, `__bootstrap__` and the names of the feed and the sitemap.

### Two pages read a series the general way

The list and the post page load series through the CRUD route, while posts come from `/api/blog`. The second knows which
organization a public visitor is looking at, the first does not. `/api/blog` needs an endpoint that lists series, and
the pages should use it.

### A subdomain is taken for an organization

With one blog per organization, the first part of the host is looked up as an organization's slug. On `blog.example.com`
that means the organization `blog`. Before customers can have domains, each domain has to be recorded and verified, and
an unknown one has to be refused instead of showing somebody else's blog.

### The brand belongs to the app

Brand kits, layouts and menus have an `appId` and no organization. Each organization can have its own blog theme, but
not its own header. A blog fully in a customer's brand needs more than this setting.

### Sign-in stays on one host

The session cookie belongs to exactly one host, and that is a protection worth keeping. Somebody signed in at
`app.example.com` is not signed in at `blog.example.com`. Let writers sign in on the blog's own address. Do not widen
the cookie.

## Other ways to do it

| Way                                       | Why not first                                               |
| ----------------------------------------- | ----------------------------------------------------------- |
| Choose at run time, from the environment  | The browser would need the setting before its router starts |
| One app, two hosts: the site and the blog | Needs hosts, canonical addresses and caches for each        |
| Customers' own domains                    | Needs domain checks and Cloudflare for SaaS                 |
| A separate Worker for the blog            | A second app to build, brand and deploy                     |
| Rewrite `/` to `/blog` in the Worker      | The browser still sees `/` and shows the home page          |
| Switch every other package off            | The blog needs accounts, files and the brand                |

## Steps

1. Put every public blog address into one module, and use it everywhere. Nothing changes for visitors.
2. Add the missing series endpoint and use it in the two pages.
3. Add the setting, its default and its check.
4. Build the routes from it, with the reserved words.
5. Make the Worker follow: titles, theme, redirects, and a 404 status for a post that does not exist.
6. Move the feed, the sitemap and preview links, and add `/rss.xml`, `/sitemap.xml` and `robots.txt`.
7. Give the blog a default header and footer.

Decide on the way what happens to `/changelog`, which uses the same posts.

Test each step with both settings: every address in the table above, a reserved slug, a missing post, and a draft that
must stay hidden. In `org` mode, also test posts and themes of another organization.

## The domain itself

For your own domain, nothing new is needed: [use a custom domain](./CLOUDFLARE_DEPLOY.md#use-your-own-domain). For
domains your customers own, Cloudflare for SaaS has
[custom hostnames](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/domain-support/).
