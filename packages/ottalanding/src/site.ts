/**
 * Site settings and page metadata contracts.
 */

import { z } from 'zod';
import { defineFields, toZod, type Data } from './fields';
import { SectionSchema, type Section } from './sections';
import { SHARE_FIELDS, type ShareCard } from './share-card';
import { THEMES } from './themes';

const links = (label: string, itemLabel: string, max: number) =>
    ({
        kind: 'list',
        label,
        itemLabel,
        max,
        fields: {
            label: { kind: 'text', label: 'Text', required: true, placeholder: 'About' },
            href: { kind: 'url', label: 'Goes to', required: true, placeholder: '/about or https://…' },
        },
    }) as const;

export const SITE_FIELDS = defineFields({
    name: { kind: 'text', label: 'Site name', required: true },
    tagline: {
        kind: 'text',
        label: 'Tagline',
        help: 'In the footer, and in search results where a page says nothing of its own.',
    },
    theme: {
        kind: 'select',
        label: 'Theme',
        options: THEMES.map((t) => ({ value: t.id, label: t.label })),
    },
    logo: { kind: 'image', label: 'Logo', help: 'At the top of every page. A wide PNG or SVG works best.' },
    favicon: {
        kind: 'image',
        label: 'Favicon',
        help: 'The small picture in the browser tab. A square PNG, 64 × 64 or larger.',
    },
    logoIncludesName: {
        kind: 'boolean',
        label: 'The logo already shows the site name',
        help: 'Then the name is not written beside it a second time.',
    },
    brandColor: {
        kind: 'color',
        label: 'Brand colour',
        help: 'Takes the place of the theme’s own on buttons and large areas. Text on it turns light or dark by itself.',
    },
    siteUrl: {
        kind: 'url',
        absolute: true,
        label: 'Public URL',
        placeholder: 'https://example.com',
        help: 'Where the site is served. With it, every page here links to the live one.',
    },
    leadEmail: {
        kind: 'email',
        label: 'Send new entries to',
        placeholder: 'you@example.com',
        help: 'One short email a minute or so after someone writes. Leave it empty to only collect them in the inbox.',
    },
    nav: links('Header links', 'Link', 8),
    navCtaLabel: { kind: 'text', label: 'Button text', placeholder: 'Get started' },
    navCtaHref: { kind: 'url', label: 'Button link', placeholder: '/signup or https://…' },
    footerLinks: links('Footer links', 'Link', 12),
    footerNote: { kind: 'text', label: 'Footer note', placeholder: '© 2026 Acme Inc.' },
    /** The default social image, used by every page without its own. */
    share: { kind: 'group', label: 'Social image', fields: SHARE_FIELDS },
});

export type SiteSettings = Data<typeof SITE_FIELDS>;
export const SiteSettingsSchema = toZod(SITE_FIELDS);

/** `/`, `/about`, `/docs/getting-started` — lowercase slug segments only. */
export const PAGE_PATH = /^\/([a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/;

/** Maximum stored size of one page's sections (UTF-8 bytes of the JSON). */
export const PAGE_CONTENT_BUDGET_BYTES = 512 * 1024;

export const PageInputSchema = z.object({
    path: z.string().trim().max(200).regex(PAGE_PATH, 'Use lowercase words and dashes, starting with / (e.g. /about)'),
    title: z.string().trim().min(1, 'This cannot be empty').max(120),
    description: z.string().trim().max(300).optional().default(''),
    published: z.boolean().optional().default(false),
    /** This page's own social image; without one, the site's is used. */
    share: toZod(SHARE_FIELDS).optional(),
    sections: z
        .array(SectionSchema)
        .max(40)
        .optional()
        .default([])
        .superRefine((sections, ctx) => {
            // Ids key the editor's state and React lists; duplicates would edit and delete together.
            if (new Set(sections.map((s) => s.id)).size !== sections.length) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Each section needs a unique id.' });
            }
            // Stay far below D1's ~2 MB row limit, with an error the editor can show.
            if (new TextEncoder().encode(JSON.stringify(sections)).length > PAGE_CONTENT_BUDGET_BYTES) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'This page has too much content. Split it into more pages.',
                });
            }
        }),
});

export type PageInput = z.input<typeof PageInputSchema>;

/** A page as the renderer and admin see it. */
export type LandingPageData = {
    id: string;
    path: string;
    title: string;
    description: string;
    published: boolean;
    share?: ShareCard;
    sections: Section[];
    updatedAt?: string;
};
