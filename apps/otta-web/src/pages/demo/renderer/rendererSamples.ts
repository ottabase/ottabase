/**
 * One of everything the renderer draws, for the picker on /demo/renderer. A sample is a block exactly as
 * @ottabase/ottaeditor saves it; `versions` are the settings of that block worth seeing beside each other.
 */
import type { Block } from '@ottabase/ottarenderer';

export interface BlockSample {
    id: string;
    label: string;
    versions: { label: string; blocks: Block[] }[];
}

export interface BlockGroup {
    label: string;
    samples: BlockSample[];
}

const photo = (id: string, width = 1200, extra = '') =>
    `https://images.unsplash.com/photo-${id}?w=${width}&q=80${extra}`;
const NEBULA = '1462331940025-496dfbfc7564';
const EARTH = '1446776811953-b23d57bd21aa';
const NIGHT = '1451187580459-43490279c0fa';
const ASTRONAUT = '1454789548928-9efd52dc4031';
const PLANET = '1614732414444-096e5f1122d5';
const STARS = '1516339901601-2e1b62dc0c45';
const FILM = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';

const block = (type: string, data: Record<string, unknown>): Block => ({ type, data });
const one = (type: string, data: Record<string, unknown>) => [{ label: 'Default', blocks: [block(type, data)] }];
const p = (text: string) => block('paragraph', { text });
const h = (text: string, level = 2) => block('header', { text, level });

const pictures = [
    [NEBULA, 'A shell of gas, lit from inside'],
    [EARTH, 'Home, from four hundred kilometres'],
    [ASTRONAUT, 'Out for a walk'],
    [NIGHT, 'The night side, awake'],
    [PLANET, 'A small red neighbour'],
    [STARS, 'Eight minutes of open shutter'],
].map(([id, caption]) => ({ media: photo(id, 900), caption, alt: caption, mediaKind: 'image' as const }));

const gallery = (label: string, layout: string, count = pictures.length) => ({
    label,
    blocks: [
        block('mediaGallery', { layout, caption: 'Press a picture to open it.', items: pictures.slice(0, count) }),
    ],
});

const said = {
    quote: 'We were airborne in one afternoon. The page held together better than we did.',
    authorName: 'Icarus',
    authorRole: 'Flight director',
    authorCompany: 'Halden Launch',
    verified: true,
    rating: 5,
};
const testimonial = (label: string, variant: string) => ({
    label,
    blocks: [block('testimonial', { ...said, variant })],
});

const reviewed = {
    title: 'A telescope for a balcony',
    content: 'Two weeks of clear nights, one of them freezing. It found Saturn before I had finished my tea.',
    summary: 'The one to buy if you live under street lights.',
    pros: ['Up and pointing in three minutes', 'Forgives a wobbly table'],
    cons: ['The finder fogs over', 'Heavier than it looks'],
    rating: 4.5,
    maxStars: 5,
    image: photo(STARS),
    linkUrl: 'https://example.com/telescope',
    linkLabel: 'See the maker’s page',
};

const cta = (label: string, style: string) => ({
    label,
    blocks: [block('cta', { text: 'Read the flight plan', url: '/docs', style, alignment: 'center' })],
});

const questions = [
    {
        question: 'Can I see it without a telescope?',
        answer: 'Yes. Look west an hour after sunset, two fingers above the roofs.',
    },
    { question: 'What if it is cloudy?', answer: 'Then it is still there. Try again on Thursday.' },
    { question: 'Is it safe to look at?', answer: 'At night, always.' },
];

const comparison = {
    before: photo(EARTH, 1200, '&sat=-100'),
    after: photo(EARTH),
    beforeLabel: 'Without colour',
    afterLabel: 'With',
    sliderPosition: 46,
    caption: 'Hold the line and pull it. Double-click steps it through the ends.',
};

export const BLOCK_GROUPS: BlockGroup[] = [
    {
        label: 'Words',
        samples: [
            {
                id: 'paragraph',
                label: 'Paragraph',
                versions: [
                    {
                        label: 'Marks',
                        blocks: [
                            p(
                                'A paragraph can carry <b>bold</b>, <i>italic</i>, <u>an underline</u>, <mark>a highlight</mark>, <code>inline code</code>, <a href="https://example.com">a link</a>, H<sub>2</sub>O and a key to press, <kbd>K</kbd>.',
                            ),
                            p(
                                'Some words explain themselves when you <span data-title="Perigee" data-annotation="The point of an orbit nearest the Earth.">point at them</span>, and some stay covered: the capsule lands <span class="cdx-spoiler">upside down, every time</span>.',
                            ),
                        ],
                    },
                ],
            },
            {
                id: 'header',
                label: 'Headings',
                versions: [
                    {
                        label: 'All six',
                        blocks: [1, 2, 3, 4, 5, 6].map((level) => h(`Heading ${level}, the sky at that size`, level)),
                    },
                ],
            },
            {
                id: 'list',
                label: 'List',
                versions: [
                    {
                        label: 'Bullets',
                        blocks: [
                            block('list', {
                                style: 'unordered',
                                items: [
                                    { content: 'A flask of something hot' },
                                    {
                                        content: 'Two maps',
                                        items: [{ content: 'One of the sky' }, { content: 'One of the car park' }],
                                    },
                                    { content: 'A red torch' },
                                ],
                            }),
                        ],
                    },
                    {
                        label: 'Numbers',
                        blocks: [
                            block('list', {
                                style: 'ordered',
                                items: [
                                    { content: 'Find north' },
                                    {
                                        content: 'Wait for your eyes',
                                        items: [{ content: 'Twenty minutes' }, { content: 'No phone' }],
                                    },
                                    { content: 'Look up' },
                                ],
                            }),
                        ],
                    },
                ],
            },
            {
                id: 'checklist',
                label: 'Checklist',
                versions: one('checklist', {
                    items: [
                        { text: 'Charge the <b>red torch</b>', checked: true },
                        { text: 'Tell someone where you are going', checked: true },
                        { text: 'Pack a second pair of socks', checked: false },
                    ],
                }),
            },
            {
                id: 'quote',
                label: 'Quote',
                versions: (['left', 'center', 'right'] as const).map((alignment) => ({
                    label: { left: 'Left', center: 'Centre', right: 'Right' }[alignment],
                    blocks: [
                        block('quote', {
                            text: 'We came all this way to explore the Moon, and the most important thing is that we discovered the Earth.',
                            caption: 'Bill Anders, Apollo 8',
                            alignment,
                        }),
                    ],
                })),
            },
            {
                id: 'warning',
                label: 'Warning',
                versions: one('warning', {
                    title: 'Never point it at the Sun',
                    message:
                        'Not for a second, not through cloud. The lens will do to your eye what it does to a leaf.',
                }),
            },
            {
                id: 'spoiler',
                label: 'Spoiler',
                versions: one('spoiler', {
                    text: 'The signal was the microwave in the staff kitchen. They opened the door early, every lunchtime, for seventeen years.',
                }),
            },
            {
                id: 'delimiter',
                label: 'Break',
                versions: (['star', 'dash', 'line'] as const).map((style) => ({
                    label: { star: 'Dots', dash: 'Dash', line: 'Line' }[style],
                    blocks: [
                        p('The last light went at nine.'),
                        block('delimiter', { style, lineWidth: 60 }),
                        p('By four the frost had reached the lens.'),
                    ],
                })),
            },
        ],
    },
    {
        label: 'Code and numbers',
        samples: [
            {
                id: 'code',
                label: 'Code',
                versions: one('code', {
                    language: 'typescript',
                    showLineNumbers: true,
                    highlightLines: '2',
                    code: 'const orbit = 92 * 60; // seconds\nconst perDay = Math.round(86_400 / orbit);\n\nconsole.log(`${perDay} sunrises a day`);',
                }),
            },
            {
                id: 'table',
                label: 'Table',
                versions: one('table', {
                    withHeadings: true,
                    content: [
                        ['World', 'Moons', 'Day', 'Worth a look'],
                        ['Mars', '2', '25 h', 'When it is close, every two years'],
                        ['Jupiter', '95', '10 h', 'Always. Four of its moons too'],
                        ['Saturn', '146', '11 h', 'Once, and you will not forget it'],
                    ],
                }),
            },
        ],
    },
    {
        label: 'Pictures',
        samples: [
            {
                id: 'image',
                label: 'Picture',
                versions: [
                    { label: 'Plain', data: {} },
                    { label: 'Mounted', data: { withBorder: true } },
                    { label: 'Tinted', data: { withBackground: true } },
                    { label: 'Full column', data: { featuredImage: true } },
                    { label: 'Square', data: { aspectRatio: '1:1' } },
                ].map(({ label, data }) => ({
                    label,
                    blocks: [
                        block('image', { image: photo(NEBULA), caption: 'A shell of gas, lit from inside.', ...data }),
                    ],
                })),
            },
            {
                id: 'mediaGallery',
                label: 'Gallery',
                versions: [
                    gallery('Mosaic', 'mosaic'),
                    gallery('Even', 'grid-balanced'),
                    gallery('Lead', 'grid-featured', 5),
                    gallery('Masonry', 'masonry'),
                    gallery('Filmstrip', 'filmstrip'),
                ],
            },
            {
                id: 'beforeAfter',
                label: 'Before and after',
                versions: [
                    { label: 'Side by side', blocks: [block('beforeAfter', comparison)] },
                    {
                        label: 'Top and bottom',
                        blocks: [block('beforeAfter', { ...comparison, orientation: 'vertical' })],
                    },
                ],
            },
            {
                id: 'imageHotspots',
                label: 'Points on a picture',
                versions: one('imageHotspots', {
                    image: photo(ASTRONAUT),
                    alt: 'An astronaut working outside a spacecraft',
                    caption: 'Press a number, or its name.',
                    hotspots: [
                        {
                            id: 'a',
                            x: 53,
                            y: 34,
                            title: 'No rope',
                            content: 'The first walk without one, in 1984. The seat does the steering.',
                        },
                        { id: 'b', x: 82, y: 14, title: 'Nothing', content: 'It goes on for some time.' },
                        { id: 'c', x: 9, y: 86, title: 'Home', content: 'Under the cloud, going the other way.' },
                    ],
                }),
            },
        ],
    },
    {
        label: 'Films, files and places',
        samples: [
            {
                id: 'mediaEmbed',
                label: 'Film, sound, file',
                versions: [
                    {
                        label: 'Film',
                        blocks: [
                            block('mediaEmbed', {
                                media: FILM,
                                title: 'Five seconds of a flower',
                                mediaKind: 'video',
                                caption: 'Its own first frame, until you press play.',
                            }),
                        ],
                    },
                    {
                        label: 'Sound',
                        blocks: [
                            block('mediaEmbed', {
                                media: 'https://interactive-examples.mdn.mozilla.net/media/cc0-audio/t-rex-roar.mp3',
                                title: 'What a big lizard might have said',
                                mediaKind: 'audio',
                            }),
                        ],
                    },
                    {
                        label: 'File',
                        blocks: [
                            block('mediaEmbed', {
                                media: 'https://example.com/flight-plan.pdf',
                                title: 'The flight plan',
                                mediaKind: 'pdf',
                            }),
                        ],
                    },
                ],
            },
            {
                id: 'embed',
                label: 'Embed',
                versions: one('embed', {
                    service: 'youtube',
                    source: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
                    embed: 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
                    width: 16,
                    height: 9,
                    caption: 'Anything with an embed address, in a frame that keeps its shape while it loads.',
                }),
            },
            {
                id: 'linkTool',
                label: 'Link',
                versions: one('linkTool', {
                    link: 'https://example.com/night-sky',
                    meta: {
                        title: 'What is up tonight, for people who forget to look',
                        description: 'One paragraph a day about the sky above you. No equipment needed.',
                        site_name: 'example.com',
                        image: { url: photo(NIGHT, 700) },
                    },
                }),
            },
            {
                id: 'map',
                label: 'Map',
                versions: one('map', {
                    url: 'https://www.openstreetmap.org/#map=13/28.7606/-17.8850',
                    provider: 'openstreetmap',
                    height: 340,
                    caption: 'La Palma. Bring a coat.',
                }),
            },
        ],
    },
    {
        label: 'People and verdicts',
        samples: [
            {
                id: 'testimonial',
                label: 'Testimonial',
                versions: [
                    testimonial('Card', 'card'),
                    testimonial('Featured', 'featured'),
                    testimonial('Bubble', 'quote-bubble'),
                    testimonial('Side by side', 'side-by-side'),
                    testimonial('Minimal', 'minimal'),
                ],
            },
            {
                id: 'review',
                label: 'Review',
                versions: [
                    { label: 'Full', blocks: [block('review', reviewed)] },
                    { label: 'Compact', blocks: [block('review', { ...reviewed, compact: true, content: '' })] },
                ],
            },
        ],
    },
    {
        label: 'Things to press',
        samples: [
            {
                id: 'steps',
                label: 'Steps',
                versions: one('steps', {
                    items: [
                        { title: 'Strap in', content: 'Left over right. Everyone gets this wrong once.' },
                        { title: 'Count down', content: 'Out loud. It is for you, not for the rocket.' },
                        { title: 'Hold on', content: 'Eight minutes, and then nothing weighs anything.' },
                    ],
                }),
            },
            {
                id: 'faq',
                label: 'Questions',
                versions: [
                    { label: 'Folded', blocks: [block('faq', { style: 'accordion', items: questions })] },
                    { label: 'Open', blocks: [block('faq', { style: 'flat', items: questions })] },
                ],
            },
            {
                id: 'cta',
                label: 'Button',
                versions: [
                    cta('Primary', 'primary'),
                    cta('Outline', 'outline'),
                    cta('Secondary', 'secondary'),
                    cta('Ghost', 'ghost'),
                ],
            },
        ],
    },
    {
        label: 'Around the text',
        samples: [
            {
                id: 'layout',
                label: 'Columns',
                versions: [
                    ['Two', '1-1', 2],
                    ['Wide first', '2-1', 2],
                    ['Three', '1-1-1', 3],
                ].map(([label, preset, count]) => ({
                    label: label as string,
                    blocks: [
                        block('layout', {
                            preset,
                            columns: [
                                {
                                    content: {
                                        blocks: [h('Launch', 3), p('Eight minutes of noise, then none at all.')],
                                    },
                                },
                                { content: { blocks: [h('Orbit', 3), p('Sixteen sunrises before you go to bed.')] } },
                                {
                                    content: {
                                        blocks: [h('Landing', 3), p('Everything weighs too much, you included.')],
                                    },
                                },
                            ].slice(0, count as number),
                        }),
                    ],
                })),
            },
            {
                id: 'disclosure',
                label: 'Disclosure',
                versions: one('disclosure', {
                    aiEnabled: true,
                    aiLevel: 'custom',
                    aiPercent: 20,
                    sponsoredEnabled: true,
                    sponsoredType: 'custom',
                    sponsoredText: 'The telescope was lent to us and has gone back.',
                }),
            },
            {
                id: 'references',
                label: 'References',
                versions: (['numbered', 'footnote'] as const).map((style) => ({
                    label: { numbered: 'Numbered', footnote: 'Footnotes' }[style],
                    blocks: [
                        block('references', {
                            style,
                            items: [
                                {
                                    url: 'https://example.com/earthrise',
                                    title: 'Earthrise, frame by frame',
                                    authors: 'The image desk',
                                    year: '2018',
                                    note: 'Where the first quote comes from.',
                                },
                                {
                                    url: 'https://example.com/moons',
                                    title: 'How many moons is it now?',
                                    year: '2025',
                                    accessedDate: '2026-12-02',
                                },
                            ],
                        }),
                    ],
                })),
            },
            {
                id: 'raw',
                label: 'HTML',
                versions: one('raw', {
                    html: '<p>One snippet nobody wrote a block for, <strong>cleaned</strong> on its way out.</p>',
                }),
            },
        ],
    },
];

/** A short piece that uses the blocks the way an article does. */
export const ARTICLE: Block[] = [
    h('How to see Saturn from a car park', 1),
    p(
        'You do not need a dark sky, a good telescope or a warm coat. You need all three to enjoy it, but you do not need them to <mark>see the rings</mark>.',
    ),
    h('Before you go'),
    block('checklist', {
        items: [
            { text: 'Something to lean on', checked: true },
            { text: 'A red torch, or a white one and a crisp packet', checked: true },
            { text: 'Somebody to say “oh” to', checked: false },
        ],
    }),
    block('image', { image: photo(NIGHT), featuredImage: true, caption: 'The night side, awake.' }),
    h('Once you are there'),
    block('steps', {
        items: [
            { title: 'Find the bright one that does not twinkle', content: 'Stars twinkle. Planets do not.' },
            { title: 'Start at the lowest power', content: 'You are looking for something to look at.' },
            { title: 'Wait', content: 'The air clears for half a second at a time.' },
        ],
    }),
    block('quote', { text: 'It looks like a sticker of itself.', caption: 'Everyone, the first time' }),
    p('Then turn the telescope towards the person beside you in the queue and let them have a go.'),
];

export const HTML_SAMPLE = `<h2>Notes from the night shift</h2>
<p>The dome opened at <strong>21:40</strong>, twenty minutes late.</p>
<script>steal(document.cookie)</script>
<ul>
  <li onclick="alert('hi')">Cloud until midnight</li>
  <li>Clear after, with <a href="javascript:alert(1)">one bad link</a></li>
</ul>
<blockquote>We saw it for eleven seconds.</blockquote>`;
