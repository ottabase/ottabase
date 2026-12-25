/**
 * Drawing the social image on a 2D canvas. Browser-only (canvas types), so it is exported from
 * `@ottabase/ottalanding/react`, never the root: Workers import the root for `SHARE_FIELDS`.
 */

import { SHARE_CARD_SIZE } from './share-card';
import { readableOn, type ThemeId } from './themes';

/** What `drawShareCard` needs: the card's text and colors, already-loaded images, and font families. */
export type ShareCardScene = {
    heading: string;
    subtext?: string;
    /** `#rrggbb` */
    color: string;
    background?: CanvasImageSource & { width: number; height: number };
    logo?: CanvasImageSource & { width: number; height: number };
    siteName: string;
    /** Shown top-right, e.g. `acme.dev`. */
    domain?: string;
    fonts: { heading: string; body: string };
    /** Sets the heading in the theme's own voice and adds its figure. Without one the card is plain. */
    theme?: ThemeId;
};

/** The slice of CanvasRenderingContext2D the card uses (lets tests pass a fake). */
type Ctx = Pick<
    CanvasRenderingContext2D,
    | 'fillStyle'
    | 'font'
    | 'globalAlpha'
    | 'textBaseline'
    | 'fillRect'
    | 'fillText'
    | 'measureText'
    | 'drawImage'
    | 'createLinearGradient'
    | 'beginPath'
    | 'arc'
    | 'fill'
    | 'save'
    | 'restore'
    | 'textAlign'
>;

/**
 * Break `text` into at most `maxLines` lines that fit `maxWidth` in the context's current font.
 * Words never split; a word longer than a line overflows rather than breaking mid-word, and text
 * past the last line is cut with an ellipsis.
 */
export function wrapLines(ctx: Pick<Ctx, 'measureText'>, text: string, maxWidth: number, maxLines: number): string[] {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (let i = 0; i < words.length; i++) {
        const next = line ? `${line} ${words[i]}` : words[i];
        if (!line || ctx.measureText(next).width <= maxWidth) {
            line = next;
            continue;
        }
        if (lines.length === maxLines - 1) {
            lines.push(ellipsize(ctx, `${line} ${words.slice(i).join(' ')}`, maxWidth));
            return lines;
        }
        lines.push(line);
        line = words[i];
    }
    if (line) lines.push(line);
    return lines;
}

function ellipsize(ctx: Pick<Ctx, 'measureText'>, text: string, maxWidth: number): string {
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1).trimEnd();
    return `${t}…`;
}

/** Scale-to-cover source rectangle for drawing `img` into a w×h box without distortion. */
function cover(img: { width: number; height: number }, w: number, h: number) {
    const scale = Math.max(w / img.width, h / img.height);
    const sw = w / scale;
    const sh = h / scale;
    return [(img.width - sw) / 2, (img.height - sh) / 2, sw, sh] as const;
}

const PAD = 72;

/** How each theme speaks on a card: the cut of its heading face, its largest size and its line height. */
const VOICES: Record<ThemeId | 'plain', { cut: string; max: number; leading: number }> = {
    plain: { cut: '700', max: 108, leading: 1.06 },
    launch: { cut: '800', max: 112, leading: 1 },
    editorial: { cut: '400', max: 128, leading: 0.98 },
    bold: { cut: '900 extra-condensed', max: 184, leading: 1 },
};

/** Every cut a card is written in, as CSS font shorthands: a canvas draws a fallback for one not loaded yet. */
export function shareCardFonts({ theme, fonts }: Pick<ShareCardScene, 'theme' | 'fonts'>): string[] {
    return [
        `${VOICES[theme ?? 'plain'].cut} 76px "${fonts.heading}"`,
        `600 34px "${fonts.body}"`,
        `500 34px "${fonts.body}"`,
    ];
}

/** The theme's figure, in the ink at low strength, so it never fights the words over it. */
function drawFigure(ctx: Ctx, theme: ThemeId | undefined, W: number, H: number): void {
    if (theme === 'launch') {
        // The climbing bars, from the baseline of the card up its right side.
        const bars = 26;
        const width = W / bars;
        for (let n = 0; n < bars; n++) {
            const t = n / (bars - 1);
            const height = H * (0.02 + 0.9 * t ** 2.6);
            ctx.globalAlpha = 0.03 + 0.17 * t;
            // Whole pixels: a bar on a half pixel shows a seam beside the next one.
            const x = Math.round(n * width);
            ctx.fillRect(x, Math.round(H - height), Math.round((n + 1) * width) - x, Math.ceil(height));
        }
    } else if (theme === 'editorial') {
        // The two rules under a magazine's name.
        ctx.fillRect(PAD, 132, W - PAD * 2, 4);
        ctx.fillRect(PAD, 141, W - PAD * 2, 1);
    }
    ctx.globalAlpha = 1;
}

/** Draw the card onto a 1200×630 context. Pure: everything it needs arrives in `scene`. */
export function drawShareCard(ctx: Ctx, scene: ShareCardScene): void {
    const { width: W, height: H } = SHARE_CARD_SIZE;
    const withImage = Boolean(scene.background?.width);
    const ink = withImage ? '#ffffff' : readableOn(scene.color);
    const voice = VOICES[scene.theme ?? 'plain'];

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = scene.color;
    ctx.fillRect(0, 0, W, H);

    if (withImage && scene.background) {
        ctx.drawImage(scene.background, ...cover(scene.background, W, H), 0, 0, W, H);
        // Darker toward the foot, where the words are, so white type reads on any photo.
        const shade = ctx.createLinearGradient(0, 0, 0, H);
        shade.addColorStop(0, 'rgba(0,0,0,0.5)');
        shade.addColorStop(0.35, 'rgba(0,0,0,0.38)');
        shade.addColorStop(1, 'rgba(0,0,0,0.82)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = ink;
    } else {
        ctx.fillStyle = ink;
        drawFigure(ctx, scene.theme, W, H);
    }

    // Brand row: logo (or just the name) on the left, the domain on the right. Set large: the card
    // is mostly seen 300 pixels wide.
    let x = PAD;
    const rowY = 60;
    if (scene.logo?.width) {
        const h = 56;
        const w = Math.min((scene.logo.width / scene.logo.height) * h, 280);
        ctx.drawImage(scene.logo, x, rowY, w, h);
        x += w + 18;
    }
    // When the heading already is the site's name (the site's default card), don't say it twice.
    if (scene.heading.trim() !== scene.siteName.trim()) {
        ctx.font = `600 34px "${scene.fonts.body}", system-ui, sans-serif`;
        ctx.fillText(scene.siteName, x, rowY + 40);
    }
    if (scene.domain) {
        ctx.font = `500 30px "${scene.fonts.body}", system-ui, sans-serif`;
        ctx.textAlign = 'right';
        ctx.fillText(scene.domain, W - PAD, rowY + 40);
        ctx.textAlign = 'left';
    }

    // Heading: the largest size, down to 48px, at which it fits in three lines and its own height.
    const maxWidth = W - PAD * 2;
    const sub = scene.subtext?.trim();
    ctx.font = `500 34px "${scene.fonts.body}", system-ui, sans-serif`;
    const subLines = sub ? wrapLines(ctx, sub, maxWidth, 2) : [];
    const subHeight = subLines.length ? 26 + subLines.length * 46 : 0;
    const room = H - PAD - 168 - subHeight;
    let size = voice.max;
    let lines: string[] = [];
    for (; size >= 48; size -= 4) {
        ctx.font = `${voice.cut} ${size}px "${scene.fonts.heading}", system-ui, sans-serif`;
        lines = wrapLines(ctx, scene.heading, maxWidth, 3);
        const fits = !lines.at(-1)?.endsWith('…') && lines.every((l) => ctx.measureText(l).width <= maxWidth);
        if (fits && lines.length * size * voice.leading <= room) break;
    }
    size = Math.max(size, 48);
    const lineHeight = Math.round(size * voice.leading);

    // The text sits on the foot of the card: the last line of it on the same margin as the sides.
    let y = H - PAD - subHeight - (lines.length - 1) * lineHeight - (subLines.length ? 0 : Math.round(size * 0.04));
    for (const line of lines) {
        ctx.fillText(line, PAD - Math.round(size * 0.03), y);
        y += lineHeight;
    }
    if (subLines.length) {
        y += 26 + 46 - lineHeight;
        ctx.font = `500 34px "${scene.fonts.body}", system-ui, sans-serif`;
        for (const line of subLines) {
            ctx.fillText(line, PAD, y);
            y += 46;
        }
    }
    ctx.restore();
}
