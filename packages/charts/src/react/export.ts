/**
 * Save a rendered chart as a file. Charts draw with CSS variables and Tailwind classes,
 * which a standalone file cannot resolve, so every computed fill, stroke and font is
 * written onto a clone first.
 */

const COPIED = [
    'fill',
    'fill-opacity',
    'stop-color',
    'stop-opacity',
    'stroke',
    'stroke-width',
    'stroke-dasharray',
    'stroke-linecap',
    'stroke-linejoin',
    'paint-order',
    'opacity',
    'font-family',
    'font-size',
    'font-weight',
    'text-anchor',
    'dominant-baseline',
] as const;

/** A self-contained SVG string of a chart's `<svg>` element, with styles inlined and a background. */
export function chartToSvg(svg: SVGSVGElement, background = 'transparent'): string {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const source = svg.querySelectorAll<SVGElement>('*');
    const target = clone.querySelectorAll<SVGElement>('*');
    source.forEach((el, i) => {
        const computed = getComputedStyle(el);
        const out = target[i];
        if (!out) return;
        for (const prop of COPIED) {
            const v = computed.getPropertyValue(prop);
            if (v) out.style.setProperty(prop, v);
        }
        // Clip paths keep their ids; transitions would replay in a viewer.
        out.style.removeProperty('transition');
        out.removeAttribute('class');
    });
    const w = svg.clientWidth || Number(svg.getAttribute('width')) || 0;
    const h = svg.clientHeight || Number(svg.getAttribute('height')) || 0;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
    clone.removeAttribute('class');
    clone.removeAttribute('aria-hidden');
    if (background !== 'transparent') {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('width', '100%');
        rect.setAttribute('height', '100%');
        rect.setAttribute('fill', background);
        clone.insertBefore(rect, clone.firstChild);
    }
    return new XMLSerializer().serializeToString(clone);
}

/** The chart as someone else will meet it: with its title, its colour keys and room around it. */
function framed(root: Element, svg: SVGSVGElement, background: string, title: string | undefined): string {
    const width = svg.clientWidth || Number(svg.getAttribute('width')) || 0;
    const height = svg.clientHeight || Number(svg.getAttribute('height')) || 0;
    const ink = getComputedStyle(root);
    const ns = 'http://www.w3.org/2000/svg';
    const page = document.createElementNS(ns, 'svg');
    const text = (content: string, x: number, y: number, size: number, weight = '400') => {
        const el = document.createElementNS(ns, 'text');
        el.setAttribute('x', String(x));
        el.setAttribute('y', String(y));
        el.setAttribute('style', `font: ${weight} ${size}px ${ink.fontFamily.replace(/"/g, "'")}; fill: ${ink.color}`);
        el.textContent = content;
        page.appendChild(el);
    };
    let y = PAGE;
    if (title) {
        text(title, PAGE, y + 14, 15, '600');
        y += 32;
    }
    // Names at the line ends are part of the drawing already; a row of keys is not.
    const keys = [...root.querySelectorAll('[data-slot="chart-legend"] li')].filter(
        (li) => !li.querySelector('[aria-pressed="false"]'),
    );
    if (keys.length) {
        let x = PAGE;
        for (const li of keys) {
            const mark = li.querySelector('path');
            const line = li.querySelector<HTMLElement>('span[aria-hidden="true"]');
            const color = mark
                ? getComputedStyle(mark).fill
                : line
                  ? getComputedStyle(line).backgroundColor
                  : ink.color;
            const name = li.textContent?.trim() ?? '';
            const w = 18 + name.length * 6.6 + 18;
            if (x > PAGE && x + w > PAGE + width) {
                x = PAGE;
                y += 20;
            }
            const key = document.createElementNS(ns, 'rect');
            key.setAttribute('x', String(x));
            key.setAttribute('y', String(mark ? y + 2 : y + 6));
            key.setAttribute('width', mark ? '10' : '12');
            key.setAttribute('height', mark ? '10' : '2');
            key.setAttribute('rx', mark ? '2' : '1');
            key.setAttribute('fill', color);
            page.appendChild(key);
            text(name, x + 18, y + 11, 12);
            x += w;
        }
        y += 26;
    }
    const w = width + PAGE * 2;
    const h = y + height + PAGE;
    page.setAttribute('xmlns', ns);
    page.setAttribute('width', String(w));
    page.setAttribute('height', String(h));
    page.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const paper = document.createElementNS(ns, 'rect');
    paper.setAttribute('width', '100%');
    paper.setAttribute('height', '100%');
    paper.setAttribute('fill', background);
    page.insertBefore(paper, page.firstChild);
    const drawing = new DOMParser().parseFromString(chartToSvg(svg), 'image/svg+xml').documentElement;
    drawing.setAttribute('x', String(PAGE));
    drawing.setAttribute('y', String(y));
    drawing.setAttribute('overflow', 'visible');
    page.appendChild(document.importNode(drawing, true));
    return new XMLSerializer().serializeToString(page);
}

/** Margin around an exported chart, px. */
const PAGE = 24;

export interface ExportChartOptions {
    /** Default `png`. */
    format?: 'png' | 'svg';
    /** Without extension. Default `chart`. */
    filename?: string;
    /** PNG pixel density. Default 2. */
    scale?: number;
    /** Page background behind the chart. Default: the element's computed background, else white. */
    background?: string;
    /** Written over the chart. Default: the chart's own `title`. An empty string leaves it out. */
    title?: string;
}

function download(url: string, name: string) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
}

// Revoking in the same tick as the click can cancel the download in Firefox and Safari.
const revokeLater = (url: string) => setTimeout(() => URL.revokeObjectURL(url), 30_000);

/**
 * Download a chart with its title and colour keys, so the file makes sense on its own. Pass the chart's root element
 * (anything containing one chart). Given a bare `<svg>` it saves just that. PNG rasterises on a canvas at `scale`×.
 */
export async function exportChart(element: Element, options: ExportChartOptions = {}): Promise<void> {
    const { format = 'png', filename = 'chart', scale = 2 } = options;
    // Past the small drawings of a legend's keys: the chart is the one inside its named region.
    const svg =
        element instanceof SVGSVGElement
            ? element
            : (element.querySelector<SVGSVGElement>('[aria-roledescription="chart"] svg') ??
              element.querySelector('svg'));
    if (!svg) throw new Error('exportChart: no <svg> found');
    let background = options.background;
    if (!background) {
        // Walk up to the first painted background so dark themes export dark.
        let node: Element | null = svg;
        while (node && !background) {
            const bg = getComputedStyle(node).backgroundColor;
            if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') background = bg;
            node = node.parentElement;
        }
        background ??= '#ffffff';
    }
    const region = element instanceof SVGSVGElement ? null : element.querySelector('[aria-roledescription="chart"]');
    const markup = region
        ? framed(element, svg, background, options.title ?? region.getAttribute('aria-label') ?? undefined)
        : chartToSvg(svg, background);
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    if (format === 'svg') {
        download(url, `${filename}.svg`);
        revokeLater(url);
        return;
    }
    // The PNG is a data URL, so the blob is only needed until the image has loaded.
    try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('exportChart: could not rasterise the SVG'));
            img.src = url;
        });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round((img.width || svg.clientWidth) * scale);
        canvas.height = Math.round((img.height || svg.clientHeight) * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('exportChart: canvas unavailable');
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        download(canvas.toDataURL('image/png'), `${filename}.png`);
    } finally {
        URL.revokeObjectURL(url);
    }
}

/** Put CSV text on the clipboard. Returns false when the clipboard is unavailable (insecure context). */
export async function copyText(text: string): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
    await navigator.clipboard.writeText(text);
    return true;
}

/** Download text as a file (a CSV from `toCsv`). */
export function downloadText(text: string, filename: string, type = 'text/csv;charset=utf-8'): void {
    const url = URL.createObjectURL(new Blob([text], { type }));
    download(url, filename);
    revokeLater(url);
}
