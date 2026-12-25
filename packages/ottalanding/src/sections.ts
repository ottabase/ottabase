/**
 * The section catalog: every building block a landing page can be made of.
 *
 * Opinionated on purpose: each section has the fields we think a good landing
 * page needs, nothing more. Themes decide how each one looks.
 */

import { z } from 'zod';
import { defineFields, toZod, type Data, type Fields } from './fields';

const actions = {
    kind: 'list',
    label: 'Buttons',
    itemLabel: 'Button',
    max: 3,
    fields: {
        label: { kind: 'text', label: 'Text', required: true, placeholder: 'Get started' },
        href: { kind: 'url', label: 'Goes to', required: true, placeholder: '/signup or https://…' },
    },
} as const;

export const SECTIONS = {
    hero: {
        label: 'Hero',
        description: 'What it is, who it is for, and the first thing to do.',
        fields: defineFields({
            eyebrow: { kind: 'text', label: 'Line above it', placeholder: 'Version 2 is out' },
            title: { kind: 'text', label: 'Headline', required: true },
            subtitle: { kind: 'textarea', label: 'Supporting text' },
            actions,
            image: {
                kind: 'image',
                label: 'Image',
                help: 'A screenshot or a photo. The page works without one.',
                altKey: 'imageAlt',
            },
            imageAlt: {
                kind: 'text',
                label: 'Image description',
                help: 'What it shows, for people who cannot see it. Leave empty if it only decorates.',
            },
        }),
    },
    logos: {
        label: 'Logos',
        description: 'Who uses it, or what it works with.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading', placeholder: 'Used by' },
            items: {
                kind: 'list',
                label: 'Logos',
                itemLabel: 'Logo',
                max: 12,
                fields: {
                    name: { kind: 'text', label: 'Name', required: true },
                    logo: { kind: 'image', label: 'Logo', help: 'Without one, the name is set as text.' },
                },
            },
        }),
    },
    features: {
        label: 'Features',
        description: 'What a person gets, a few words and one sentence each.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading' },
            subtitle: { kind: 'textarea', label: 'Intro' },
            items: {
                kind: 'list',
                label: 'Features',
                itemLabel: 'Feature',
                max: 12,
                fields: {
                    title: { kind: 'text', label: 'Title', required: true },
                    description: { kind: 'textarea', label: 'Description', required: true },
                },
            },
        }),
    },
    testimonials: {
        label: 'Testimonials',
        description: 'What customers say, word for word.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading' },
            items: {
                kind: 'list',
                label: 'Quotes',
                itemLabel: 'Quote',
                max: 9,
                fields: {
                    quote: { kind: 'textarea', label: 'Quote', required: true },
                    author: { kind: 'text', label: 'Name', required: true },
                    role: { kind: 'text', label: 'Role or company' },
                    avatar: { kind: 'image', label: 'Photo' },
                },
            },
        }),
    },
    pricing: {
        label: 'Pricing',
        description: 'Up to four plans side by side, one of them featured.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading' },
            subtitle: { kind: 'textarea', label: 'Intro' },
            plans: {
                kind: 'list',
                label: 'Plans',
                itemLabel: 'Plan',
                max: 4,
                fields: {
                    name: { kind: 'text', label: 'Name', required: true },
                    price: { kind: 'text', label: 'Price', required: true, placeholder: '$19' },
                    period: { kind: 'text', label: 'Period', placeholder: '/month' },
                    description: { kind: 'text', label: 'Short description' },
                    features: { kind: 'lines', label: 'Included', help: 'One per line.' },
                    ctaLabel: { kind: 'text', label: 'Button label', placeholder: 'Start free' },
                    ctaHref: { kind: 'url', label: 'Button link' },
                    featured: { kind: 'boolean', label: 'Featured plan' },
                },
            },
        }),
    },
    faq: {
        label: 'FAQ',
        description: 'The questions people ask before they decide.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading' },
            items: {
                kind: 'list',
                label: 'Questions',
                itemLabel: 'Question',
                max: 20,
                fields: {
                    question: { kind: 'text', label: 'Question', required: true },
                    answer: { kind: 'textarea', label: 'Answer', required: true },
                },
            },
        }),
    },
    cta: {
        label: 'Call to action',
        description: 'The last thing you ask of a visitor.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading', required: true },
            subtitle: { kind: 'textarea', label: 'Supporting line' },
            actions,
        }),
    },
    contact: {
        label: 'Contact form',
        description: 'Name, email and a message. What people send lands in your inbox here.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading', placeholder: 'Get in touch' },
            subtitle: { kind: 'textarea', label: 'Intro' },
            buttonLabel: { kind: 'text', label: 'Button label', placeholder: 'Send message' },
            successMessage: {
                kind: 'text',
                label: 'Thank-you message',
                placeholder: 'Your message is with us. We answer by email.',
            },
        }),
    },
    signup: {
        label: 'Email signup',
        description: 'One email field, for a waitlist or a newsletter.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading', placeholder: 'Be first to know' },
            subtitle: { kind: 'textarea', label: 'Intro' },
            buttonLabel: { kind: 'text', label: 'Button label', placeholder: 'Join the waitlist' },
            successMessage: { kind: 'text', label: 'Thank-you message', placeholder: 'You are on the list.' },
        }),
    },
    text: {
        label: 'Text',
        description: 'Plain prose, for an about page, a story or the small print.',
        fields: defineFields({
            title: { kind: 'text', label: 'Heading' },
            body: { kind: 'textarea', label: 'Body', required: true, help: 'Separate paragraphs with a blank line.' },
        }),
    },
} as const satisfies Record<string, { label: string; description: string; fields: Fields }>;

export type SectionType = keyof typeof SECTIONS;
export const SECTION_TYPES = Object.keys(SECTIONS) as SectionType[];

export type SectionData<T extends SectionType> = Data<(typeof SECTIONS)[T]['fields']>;

/** One block on a page. `id` is stable across edits so lists can reorder without losing state. */
export type Section = { [T in SectionType]: { id: string; type: T; data: SectionData<T> } }[SectionType];

const sectionSchemas = SECTION_TYPES.map((type) =>
    z.object({ id: z.string().min(1).max(64), type: z.literal(type), data: toZod(SECTIONS[type].fields) }),
);

export const SectionSchema = z.discriminatedUnion(
    'type',
    sectionSchemas as unknown as [z.ZodDiscriminatedUnionOption<'type'>, ...z.ZodDiscriminatedUnionOption<'type'>[]],
) as unknown as z.ZodType<Section>;

/** Parse stored sections, silently dropping any that no longer match the catalog. */
export function parseSections(value: unknown): Section[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((s) => {
        const r = SectionSchema.safeParse(s);
        return r.success ? [r.data] : [];
    });
}

/** A fresh, empty section of the given type. */
export function newSection(type: SectionType): Section {
    // crypto.randomUUID only exists on secure origins; an admin opened over plain http on a LAN IP lacks it.
    const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    return { id, type, data: {} } as Section;
}
