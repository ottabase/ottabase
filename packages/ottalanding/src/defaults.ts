/**
 * Starter content seeded the first time an app's landing site is read by the admin
 * (or by `/api/ottaorm/init`). Everything here is editable afterwards.
 */

import type { Section, SectionData, SectionType } from './sections';
import type { PageInput, SiteSettings } from './site';

const GITHUB = 'https://github.com/ottabase/ottabase';

export const DEFAULT_SITE: SiteSettings = {
    name: 'Ottabase',
    tagline: 'The groundwork for your next product, on your own Cloudflare account.',
    theme: 'launch',
    nav: [
        { label: 'Features', href: '/#features' },
        { label: 'Pricing', href: '/#pricing' },
        { label: 'About', href: '/about' },
        { label: 'Contact', href: '/contact' },
    ],
    navCtaLabel: 'Get the code',
    navCtaHref: GITHUB,
    footerLinks: [
        { label: 'About', href: '/about' },
        { label: 'Contact', href: '/contact' },
        { label: 'GitHub', href: GITHUB },
    ],
    footerNote: 'Runs on Cloudflare Workers.',
};

const s = <K extends SectionType>(type: K, data: SectionData<K>) => ({ id: type, type, data }) as Section;

export const DEFAULT_PAGES: PageInput[] = [
    {
        path: '/',
        title: 'Ottabase: ship the product, not the plumbing',
        description:
            'Sign-in, tenants, a CMS, uploads, queues and theming, already wired together on Cloudflare Workers.',
        published: true,
        sections: [
            s('hero', {
                eyebrow: 'Open source, MIT licensed',
                title: 'Ship the product, not the plumbing.',
                subtitle:
                    'Sign-in, tenants, a CMS, uploads, queues and theming already know about each other. Clone the repo and start on the part only you can build.',
                actions: [
                    { label: 'Get the code', href: GITHUB },
                    { label: 'See what is in it', href: '#features' },
                ],
            }),
            s('logos', {
                title: 'Runs on',
                items: [
                    { name: 'Workers' },
                    { name: 'D1' },
                    { name: 'R2' },
                    { name: 'KV' },
                    { name: 'Queues' },
                    { name: 'Durable Objects' },
                ],
            }),
            s('features', {
                title: 'The weeks before the product, already done',
                subtitle: 'More than sixty packages, one repository, and every line of it yours to change.',
                items: [
                    {
                        title: 'People and permissions',
                        description:
                            'Passwords, magic links, OAuth, passkeys and two-factor codes, with roles for every organization.',
                    },
                    {
                        title: 'Data that keeps to itself',
                        description:
                            'Models over D1 that migrate themselves. Every query carries its tenant, so one customer never reads another’s rows.',
                    },
                    {
                        title: 'Pages you can edit',
                        description: 'A block editor, a blog, a media library and this landing site, all in the admin.',
                    },
                    {
                        title: 'A look you can change live',
                        description: 'Colours, type and spacing are data. Save a brand kit and the whole app follows.',
                    },
                    {
                        title: 'Work that happens later',
                        description:
                            'Queues, scheduled tasks and email, with retries and a screen that shows what failed.',
                    },
                    {
                        title: 'Nothing to keep alive',
                        description:
                            'It is one Worker, close to whoever is asking. There is no server to patch at night.',
                    },
                ],
            }),
            s('testimonials', {
                title: 'The rules it is built by',
                // Quoted from this repository: a starter page must not make up customers.
                items: [
                    {
                        quote: 'The interesting part of a product is never the auth flow, the tenant boundary, or the media library.',
                        author: 'AGENTS.MD',
                        role: 'What is Ottabase?',
                    },
                    {
                        quote: 'Multi-tenant isolation is critical: never mix organization data across tenants.',
                        author: 'AGENTS.MD',
                        role: 'Always-on rules',
                    },
                    {
                        quote: 'If a person will copy it, it is mono. If a license lapses, the page stays.',
                        author: 'Design system',
                        role: 'The one rule',
                    },
                ],
            }),
            s('pricing', {
                title: 'Free, and yours',
                subtitle: 'You run it on your own account, so there is nobody in the middle to pay.',
                plans: [
                    {
                        name: 'Ottabase',
                        price: '$0',
                        period: 'MIT license',
                        description: 'The whole repository, for any product you like.',
                        features: ['Every package in the repo', 'Commercial use', 'No seats and no license key'],
                        ctaLabel: 'Get the code',
                        ctaHref: GITHUB,
                        featured: true,
                    },
                    {
                        name: 'Cloudflare',
                        price: 'At cost',
                        period: 'paid to them',
                        description: 'Hosting is billed to your account, at Cloudflare’s own prices.',
                        features: [
                            'Workers, D1, R2 and KV',
                            'Your data stays in your account',
                            'Leave whenever you want',
                        ],
                        ctaLabel: 'See their prices',
                        ctaHref: 'https://developers.cloudflare.com/workers/platform/pricing/',
                    },
                ],
            }),
            s('faq', {
                title: 'Before you clone it',
                items: [
                    {
                        question: 'Do I need to know Cloudflare?',
                        answer: 'No. Bindings, migrations and deploys are configured. A setup page walks you through the first run, and you write product code after that.',
                    },
                    {
                        question: 'Can I make it look like mine?',
                        answer: 'Yes. Pick a theme here and set a brand colour, or change every token from the admin. Your own components work on the same content.',
                    },
                    {
                        question: 'Is each customer’s data kept apart?',
                        answer: 'Yes. Row-level rules sit under every query, and a request without a verified organization gets nothing.',
                    },
                    {
                        question: 'What happens when Ottabase changes?',
                        answer: 'You pull the update in when you choose to. Your own changes are recorded, so an update keeps them.',
                    },
                ],
            }),
            s('signup', {
                title: 'One email when there is a release',
                subtitle: 'What changed, what to do about it, and nothing in between.',
                buttonLabel: 'Send me releases',
                successMessage: 'You are on the list. The next release will find you.',
            }),
            s('cta', {
                title: 'Clone it tonight. Have something to show by Sunday.',
                subtitle: 'The quick start takes about five minutes.',
                actions: [{ label: 'Get the code', href: GITHUB }],
            }),
        ],
    },
    {
        path: '/about',
        title: 'About Ottabase',
        description: 'Why Ottabase exists, and who it is for.',
        published: true,
        sections: [
            s('hero', {
                eyebrow: 'About',
                title: 'The boring parts, done once.',
                subtitle: 'Ottabase is for one person, or a few, with a product in mind and a weekend to start it.',
            }),
            s('text', {
                title: 'Why it exists',
                body: 'The interesting part of a product is never the sign-in form, the tenant boundary or the media library. Those are what use up the first weeks, and nobody ever thanked a founder for them.\n\nSo they are done here, once, in the open. The packages already know about each other: a comment knows who wrote it, a file knows which organization it belongs to, an email knows which mail provider may carry it.\n\nYou clone it, it is yours, and you start with the part your customers came for.',
            }),
            s('cta', {
                title: 'Building something with it?',
                subtitle: 'Say hello, or say what is missing.',
                actions: [{ label: 'Write to us', href: '/contact' }],
            }),
        ],
    },
    {
        path: '/contact',
        title: 'Contact Ottabase',
        description: 'Questions, bugs and ideas.',
        published: true,
        sections: [
            s('hero', {
                eyebrow: 'Contact',
                title: 'Tell us what you are building.',
                subtitle: 'Bugs and ideas do best on GitHub, where the next person can find the answer.',
                actions: [{ label: 'Open an issue', href: `${GITHUB}/issues` }],
            }),
            s('contact', {
                title: 'Or write to us',
                subtitle: 'Questions about using it for your product go here. The answer comes by email.',
            }),
        ],
    },
];
