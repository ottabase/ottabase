# @ottabase/ottalanding

Holds your marketing site as content: pages made of sections, menus and settings, which you edit in the admin and show
in one of three themes. Reach for it when you want a public site beside your app, and want to change it without a
deploy.

The site itself is a small Next.js app, [`apps/otta-landing`](../../apps/otta-landing/README.md). Its manual has the
deploy, the search engine side and the keys for the bot check. A [blog](../ottablog/README.md) is another package.

## Install

```bash
pnpm otta add ottalanding my-app
pnpm otta new landing my-site --web my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/ottalanding.ts`, the
line in the package list and the admin pages. The second command makes the site and points it at the same database. Then
[run the migrations](../kernel/README.md#install-packages-in-an-app) to create the tables. They also make a first site,
with pages for you to change. otta-web already has it. No preset does.

## Quick example

Open Admin > Content > Landing site, change a headline and save. The next visit to the site shows it.

The site reads the pages like this:

```tsx
import { LandingPage, LandingSite } from '@ottabase/ottalanding';
import { LandingView } from '@ottabase/ottalanding/react';

export async function render(appId: string, path: string) {
    const site = await LandingSite.findForApp(appId);
    const page = await LandingPage.findPublished(appId, path);
    if (!site || !page) return null;
    const { title, sections } = page.toPage();
    return <LandingView site={site.getSettings()} sections={sections} currentPath={path} title={title} />;
}
```

Take `appId` from the server's settings, never from the request.

## Build a page

A page has a path, a title and a list of sections. These are the sections:

| Type           | For                                                             |
| -------------- | --------------------------------------------------------------- |
| `hero`         | What it is, with buttons and a picture                          |
| `logos`        | Who uses it                                                     |
| `features`     | What it does, up to 12                                          |
| `testimonials` | What people say                                                 |
| `pricing`      | Plans, up to 4, one of them marked                              |
| `faq`          | Questions, up to 20                                             |
| `cta`          | One more nudge, with buttons                                    |
| `contact`      | A form with name, email and message                             |
| `signup`       | A form with one email field, for a waiting list or a newsletter |
| `text`         | Plain paragraphs, for a page such as About                      |

- The first section of each type can be linked to: `/#pricing`.
- A page is a draft until you publish it. "Share preview" in the editor makes a private link to a draft, and "Reset
  link" ends all earlier ones.
- The home page stays at `/`. You can unpublish it, not delete it.

## Choose a theme

| Theme       | Looks like                                                                               |
| ----------- | ---------------------------------------------------------------------------------------- |
| `launch`    | A software launch: cobalt on white, with bars that climb behind the headline             |
| `editorial` | A magazine: oxblood on rose paper, contents down the side, prices set like a menu        |
| `bold`      | A poster: yellow on aubergine, with type from edge to edge that widens under the pointer |

You can change it at any time. The content stays the same. A brand colour in the settings takes the place of the theme's
own, and the text on it turns light or dark by itself.

Each theme has a light and a dark side, and visitors can switch. Text stands out by at least 4.5 to 1 on both. The menu
on a phone opens without JavaScript.

The logo stands beside the name of the site. If the logo already shows the name, say so in the settings, and the name
becomes its description.

## Receive messages and sign-ups

Entries from the two forms land under Admin > Content > Landing site, in the inbox. There you read, answer, delete and
export them.

To get them by mail, fill in "Send new entries to" in the site's settings. One mail collects what is new.

Your code can hear of each entry too, as `lead.created` on the [bus](../events/README.md):

```typescript
import type { Subscription } from '@ottabase/events';
import type { LeadCreatedEvent } from '@ottabase/ottalanding';

export const addToList: Subscription<CloudflareEnv, LeadCreatedEvent> = {
    event: 'lead.created',
    handler: async ({ payload }) => {
        if (payload.kind === 'signup') console.log(payload.leadId, payload.email);
    },
};
```

An entry can come twice, so remember its `leadId`.

The task `landing:notify-leads` does both, once a minute. If your Queues limit is tight, make it slower under Admin >
Infrastructure > Scheduled tasks. Without a working mail provider the task fails, and the entries wait.

### Spam

A hidden field and a form filled in within 2.5 seconds give a bot away. It sees the thank-you, and nothing is stored.
One network can send 5 entries in 10 minutes. Its address is kept only as a hash. For more, switch on
[Turnstile](../../apps/otta-landing/README.md#contact-and-signup-forms).

## Make the picture for shared links

Chats and social sites show a picture for a link. The admin draws it, 1200 by 630 pixels, from a heading, a line and a
background in the theme's own look. There is one for the site, and a page can have its own. It is drawn again each time
you save.

## Add a field or a section

Every field is declared once, in `src/sections.ts` for sections and in `src/site.ts` for the settings. The type, the
check and the form in the admin all come from there:

```typescript
import { defineFields } from '@ottabase/ottalanding';

export const team = defineFields({
    heading: { kind: 'text', label: 'Heading', required: true },
    people: {
        kind: 'list',
        label: 'People',
        itemLabel: 'Person',
        max: 12,
        fields: {
            name: { kind: 'text', label: 'Name', required: true },
            photo: { kind: 'image', label: 'Photo' },
        },
    },
});
```

A new section also needs a component in each theme. TypeScript tells you which are missing.

The kinds are `text`, `textarea`, `url`, `email`, `image`, `color`, `boolean`, `select`, `lines`, `list` and `group`. An
image holds a [stored file](../ottaupload/README.md) or an address, and never an address of a stored file, so your files
can move.

## Add a theme

1. Add it to `THEMES` and its look to `LOOKS`, both in `src/themes.ts`: two fonts, a light and a dark palette, the
   corners.
2. Write `src/react/themes/<id>.tsx`, with a `Shell` for the menu and the footer and one component for each section.
3. List it in `THEME_COMPONENTS` in `src/react/view.tsx`.

Use the tokens of the [brand](../brand-engine/README.md), and no `dark:` classes. Let the layout follow the width of its
container (`@3xl:`), not of the window, or the preview in the admin will be wrong.

To use a theme in an app of your own, let Tailwind read the package, or it has no styles:

```css
@source '../../../packages/ottalanding/src';
```

Then put `themeStyles(theme, ':root', brandColor)` in the head: it has the styles and the fonts.
`apps/otta-landing/app/layout.tsx` shows how, with the visitor's light or dark choice from the first paint. For stored
pictures, tell `configureMedia` where your files are, as `lib/content.ts` does there.

To show a page inside your own admin, use `LandingPreview`. It takes what `LandingView` takes, and `scheme` and `width`.
With `onPick` a click on a section gives you its id, `nameOf` puts a word on its frame, and `focusId` brings one into
view inside the element in `scroller`.

## Reference

### Entry points

| Import                         | Holds                                                            |
| ------------------------------ | ---------------------------------------------------------------- |
| `@ottabase/ottalanding`        | The models, the sections, the themes, `createOttalandingPackage` |
| `@ottabase/ottalanding/react`  | `LandingView`, `LandingPreview`, `SchemeToggle`, `drawShareCard` |
| `@ottabase/ottalanding/schema` | The tables                                                       |

The package is TypeScript source, so a Next.js app needs it in `transpilePackages`.

### Models

| Method                                                    | Does                                                      |
| --------------------------------------------------------- | --------------------------------------------------------- |
| `LandingSite.findForApp(appId)`                           | The site, or `null`                                       |
| `LandingSite.ensureForApp(appId)`                         | The site, made first if there is none                     |
| `LandingSite.saveSettings(appId, input)`                  | Checks and saves the settings                             |
| `LandingPage.findPublished(appId, path)`, `forApp(appId)` | A page for visitors, and all pages                        |
| `LandingPage.createFor`, `updateFor`, `deleteFor`         | Change pages. An address that is taken gives `PATH_TAKEN` |
| `LandingPage.findForPreview(appId, path, token)`          | A draft, for a private link                               |
| `LandingPage.publishedPaths(appId)`                       | For a sitemap                                             |
| `LandingLead.submit(appId, input, { ipHash })`            | Takes an entry: `stored` or `ignored`                     |
| `LandingLead.overLimit(appId, ipHash)`                    | Whether this network has sent too many                    |
| `LandingLead.inbox(appId, { kind, limit, offset })`       | The entries                                               |

Something wrong in the input throws a `DomainValidationError` that names the field, such as
`sections.2.data.items.0.title`.

### Tables

`landing_sites`, `landing_pages` and `landing_leads`. They belong to an app, not to an organization, and only platform
administrators can change them.

### Routes

`/api/landing` in the web app, for platform administrators. `POST /api/leads` in the landing app, for everybody.

### Scheduled tasks

`landing:notify-leads`, every minute.

### Events

`lead.created` carries `leadId`, `kind` (`contact` or `signup`), `email`, `name`, `message`, `pagePath` and `at`.

## Limits

- The sections of one page may have 512 KB together.
- When a rule gets stricter, a stored section that no longer fits is left out, and the rest of the page stays.
- The two apps must have the same database, the same public bucket and the same app id.
- No theme loads content from another place. For anything the sections cannot say, write a page in the Next.js app.
