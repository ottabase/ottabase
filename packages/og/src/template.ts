// ============================================================
// @ottabase/og — the default card as HTML
// ============================================================
// One page, 1200 by 630, no scripts, no external CSS. It is judged at 300 pixels wide, which is
// how a feed or a chat shows it: the title as large as its length allows, one thick line in the
// accent color that loops once on its way across (Ottabase's own mark is one unbroken stroke),
// and a quiet foot with the site and the author. Whatever does not fit is left out whole, never
// cut. Fonts are the system's unless the renderer adds a `@font-face`.
// An app that wants its own look passes another `OgTemplate`; Ottabase Pro's og-studio edits
// one visually and hands the result here.
// ============================================================

import { httpUrl, isColor, OG_SIZE, type OgCard } from './card';

/** Renders a card to a complete HTML document. */
export type OgTemplate = (card: OgCard) => string;

/** Bump when the default template's output changes, so cached images are drawn again. */
export const TEMPLATE_VERSION = 'default-2';

export interface OgTemplateOptions {
    /** CSS prepended to the page: an `@font-face` or an `@import` of a web font. */
    fontCss?: string;
    /** The font stack, when `fontCss` brings one. */
    fontFamily?: string;
}

const SYSTEM_FONT = '-apple-system, "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif';

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** The room between the line and the foot, and what an eyebrow takes of it. */
const ROOM = { width: 1056, height: 370, eyebrow: 55 };
/** A title's line height, and the room its last line's tails need below it: too little for the next line to show in. */
const TIGHT = { leading: 1.04, tail: 0.1, tracking: -0.04 };
/** Scripts that stack signs above and below a letter (Arabic, Indic, Thai) need the air, and no squeezing. */
const STACKED = { leading: 1.4, tail: 0.15, tracking: 0 };
const settingOf = (title: string) => (/[\u0590-\u0eff\u1780-\u17ff]/.test(title) ? STACKED : TIGHT);
const SIZES = [132, 108, 84, 68, 56, 46, 38];

/**
 * How wide a title is, in ems of a bold sans. Reckoned, since nothing here can measure and the font is
 * whatever the browser that draws it has: a full-width letter is one em, an Indic one more, a capital
 * three quarters, a small letter or a space a little over half, a combining mark nothing.
 */
export function ems(title: string): number {
    let width = 0;
    for (const letter of title) {
        if (/\p{Mn}|\p{Me}/u.test(letter)) continue;
        if (
            /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u.test(
                letter,
            )
        )
            width += 1;
        else if (/[\u0900-\u0dff]/.test(letter)) width += /\p{Mc}/u.test(letter) ? 0.8 : 1.3;
        else if (/[MWmw@%]/.test(letter)) width += 0.98;
        else if (letter.charCodeAt(0) > 0x24f || /\p{Lu}/u.test(letter)) width += 0.74;
        else width += 0.53;
    }
    return width;
}

const linesAt = (title: string, size: number): number => Math.ceil((ems(title) * size) / ROOM.width + 0.3);
function heightAt(title: string, size: number): number {
    const { leading, tail } = settingOf(title);
    return (linesAt(title, size) * leading + tail) * size;
}

/** The largest size at which the whole title fits between the line and the foot. */
export function titleSize(title: string): number {
    return SIZES.find((size) => heightAt(title, size) <= ROOM.height) ?? SIZES[SIZES.length - 1];
}

const eyebrowFits = (title: string): boolean => heightAt(title, titleSize(title)) + ROOM.eyebrow <= ROOM.height;

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

function luminance(hex: string): number {
    const [r, g, b] = channels(hex).map((value) => {
        const share = value / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How far two `#rrggbb` colours stand apart, from 1 to 21. */
export function contrast(a: string, b: string): number {
    const [one, two] = [luminance(a), luminance(b)];
    return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

/**
 * The accent as it can be seen on this ground: a brand's deep green is made for buttons on white, and on
 * a dark card it would sink. Mixed toward the ink a tenth at a time until it stands out 4 to 1.
 */
export function visibleOn(accent: string, ground: string, ink: string): string {
    const target = channels(ink);
    for (let mix = 0; mix <= 10; mix++) {
        const hex = `#${channels(accent)
            .map((value, at) => Math.round(value + ((target[at] - value) * mix) / 10))
            .map((value) => value.toString(16).padStart(2, '0'))
            .join('')}`;
        if (contrast(hex, ground) >= 4) return hex;
    }
    return ink;
}

/** Enters at the left edge, loops once, leaves at the right: drawn past both, so it never ends on the card. */
const LINE = 'M-20 122H850C938 122 974 92 974 64A40 40 0 0 0 894 64C894 92 930 122 1018 122H1220';

/** The default template, with its options bound. */
export function createOgTemplate(options: OgTemplateOptions = {}): OgTemplate {
    const family = options.fontFamily ? `${options.fontFamily}, ${SYSTEM_FONT}` : SYSTEM_FONT;
    return (card) => {
        const size = titleSize(card.title);
        // Should a font run wider than reckoned, whole lines go, never half of one.
        const { leading, tail, tracking } = settingOf(card.title);
        const maxHeight = Math.floor((ROOM.height / size - tail) / leading) * leading + tail;
        const dark = card.theme !== 'light';
        const background = card.background && isColor(card.background) ? card.background : dark ? '#08261b' : '#f2f5f4';
        const image = httpUrl(card.imageUrl);
        const logo = httpUrl(card.logoUrl);
        const ink = image ? '#ffffff' : dark ? '#f1f6f3' : '#0c1713';
        const brand = card.accent && isColor(card.accent) ? card.accent : dark ? '#6cd5a8' : '#0c7951';
        // Over a photo the shade is what is behind the line.
        const accent = visibleOn(brand, image ? '#3a3a3a' : background, ink);
        const muted = image
            ? 'rgba(255, 255, 255, 0.86)'
            : dark
              ? 'rgba(241, 246, 243, 0.74)'
              : 'rgba(12, 23, 19, 0.7)';
        const site = card.siteName || card.domain;
        const byline = [card.author, card.date].filter(Boolean).map((value) => `<span>${escapeHtml(value!)}</span>`);
        // The address is the filler of the foot's right side: an author says more.
        if (!byline.length && card.siteName && card.domain) byline.push(`<span>${escapeHtml(card.domain)}</span>`);
        return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
${options.fontCss ?? ''}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${OG_SIZE.width}px; height: ${OG_SIZE.height}px; overflow: hidden; }
body {
    position: relative;
    background: ${background};
    color: ${ink};
    font-family: ${family};
    -webkit-font-smoothing: antialiased;
}
.image { position: absolute; inset: 0; background: url("${image ?? ''}") center / cover no-repeat; }
.shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0, 0, 0, 0.3), rgba(0, 0, 0, 0.42) 30%, rgba(0, 0, 0, 0.84)); }
.line { position: absolute; top: 0; left: 0; }
.line path { fill: none; stroke: ${accent}; stroke-width: 20; stroke-linecap: round; stroke-linejoin: round; }
/* A column that wraps: what has no room under the title goes to a second column, off the card. */
.body { position: absolute; left: 72px; top: 152px; width: ${ROOM.width}px; height: ${ROOM.height}px; overflow: hidden; display: flex; flex-flow: column wrap; justify-content: flex-end; }
.body > * { width: ${ROOM.width}px; }
.eyebrow { padding-bottom: 14px; font-size: 34px; font-weight: 600; line-height: 1.2; letter-spacing: -0.01em; color: ${muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.title { font-size: ${size}px; font-weight: 700; line-height: ${leading}; letter-spacing: ${tracking}em; text-wrap: balance; overflow-wrap: anywhere; overflow: hidden; max-height: ${maxHeight.toFixed(2)}em; padding-bottom: ${tail}em; }
.subtitle { padding-top: 4px; font-size: 36px; line-height: 1.3; letter-spacing: -0.01em; color: ${muted}; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.footer { position: absolute; left: 72px; right: 72px; bottom: 44px; display: flex; align-items: center; justify-content: space-between; gap: 40px; font-size: 32px; letter-spacing: -0.015em; color: ${muted}; white-space: nowrap; }
.site { display: flex; align-items: center; gap: 18px; min-width: 0; }
.site img { height: 52px; width: auto; max-width: 260px; object-fit: contain; }
.site b { color: ${ink}; font-weight: 700; overflow: hidden; text-overflow: ellipsis; }
.byline { display: flex; gap: 28px; }
</style>
</head>
<body>
${image ? '<div class="image"></div><div class="shade"></div>' : ''}
<svg class="line" width="1200" height="160" viewBox="0 0 1200 160" aria-hidden="true"><path d="${LINE}"/></svg>
<div class="body">
<div>${card.eyebrow && eyebrowFits(card.title) ? `<div class="eyebrow">${escapeHtml(card.eyebrow)}</div>` : ''}<h1 class="title">${escapeHtml(card.title)}</h1></div>
${card.subtitle ? `<p class="subtitle">${escapeHtml(card.subtitle)}</p>` : ''}
</div>
<div class="footer">
<div class="site">${logo ? `<img src="${escapeHtml(logo)}" alt="">` : ''}${site ? `<b>${escapeHtml(site)}</b>` : ''}</div>
${byline.length ? `<div class="byline">${byline.join('')}</div>` : ''}
</div>
</body>
</html>`;
    };
}

/** The default template with system fonts. */
export const renderOgHtml: OgTemplate = createOgTemplate();
