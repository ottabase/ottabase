/** What a utility class reads: the part of the theme in `packages/ui-tailwind/styles/tailwind.base.css` this page shows. */

export type TokenKind = 'colour' | 'radius' | 'shadow' | 'font' | 'duration' | 'ease' | 'space';

export interface ClassToken {
    /** The class as written, `hover:` and all. */
    className: string;
    kind: TokenKind;
    variable: string;
    /** For classes behind a state: "hovered", "pressed". */
    when?: string;
}

const COLOUR = /^(?:bg|text|border|ring|fill|stroke)-([a-z][a-z0-9-]*?)(?:\/\d+)?$/;
const WHEN: Record<string, string> = { hover: 'hovered', active: 'pressed', 'focus-visible': 'focused' };
/** Classes that look like colours and are sizes, positions or widths. */
const NOT_COLOUR =
    /^(xs|sm|base|lg|xl|\dxl|left|right|center|balance|pretty|nowrap|[tblrxy](?:-\d+)?|\d+|transparent|current|inherit)$/;
/** Everything the theme works out from the one `--radius`, in pixels added to it. */
const RADIUS_STEP: Record<string, number> = { sm: -4, md: -2, lg: 0, xl: 4, '2xl': 8 };

export function readClass(className: string): ClassToken | null {
    const parts = className.split(':');
    const utility = parts.pop()!;
    const when = parts.map((part) => WHEN[part]).find(Boolean);
    const make = (kind: TokenKind, variable: string): ClassToken => ({
        className,
        kind,
        variable,
        ...(when ? { when } : {}),
    });
    let match: RegExpExecArray | null;
    if ((match = /^rounded-(sm|md|lg|xl|2xl)$/.exec(utility))) return make('radius', '--radius');
    if ((match = /^shadow-(xs|sm|md|lg|xl)$/.exec(utility))) return make('shadow', `--shadow-${match[1]}`);
    if ((match = /^font-(sans|heading|mono|handwriting)$/.exec(utility))) {
        return make('font', `--font-${match[1] === 'sans' ? 'body' : match[1]}`);
    }
    if ((match = /^duration-(fast|normal|slow)$/.exec(utility))) return make('duration', `--duration-${match[1]}`);
    if (utility === 'ease-theme') return make('ease', '--ease');
    if ((match = /^(?:p|px|py|gap|m)-(section|card|element)$/.exec(utility)))
        return make('space', `--spacing-${match[1]}`);
    if ((match = COLOUR.exec(utility)) && !NOT_COLOUR.test(match[1])) {
        return make('colour', match[1] === 'sidebar' ? '--sidebar-background' : `--${match[1]}`);
    }
    return null;
}

/** How a radius class is worked out, when the theme sets only the one value. */
export function radiusRule(className: string): string {
    const step = RADIUS_STEP[className.replace(/^.*rounded-/, '')] ?? 0;
    return step === 0 ? 'var(--radius)' : `calc(var(--radius) ${step < 0 ? '-' : '+'} ${Math.abs(step)}px)`;
}

export const readClasses = (classes: string): ClassToken[] =>
    classes
        .split(/\s+/)
        .map(readClass)
        .filter((token): token is ClassToken => token !== null);

// ── The wall: every token the theme has a class for ──────────────────────

export interface Token {
    className: string;
    /** What the class is made of, as the theme writes it. It works in any CSS. */
    css: string;
}

/** The theme names one colour differently from its variable. */
const channels = (name: string) => `--${name === 'sidebar' ? 'sidebar-background' : name}`;
const colour = (name: string, className = `bg-${name}`): Token => ({ className, css: `hsl(var(${channels(name)}))` });
const text = (name: string) => colour(name, `text-${name}`);
const line = (name: string) => colour(name, `border-${name}`);
const tone = (name: string): [string, Token[]] => [
    name,
    [colour(name), text(`${name}-foreground`), text(`${name}-text`), line(`${name}-line`), colour(`${name}-soft`)],
];

export const FAMILIES: Array<[title: string, tokens: Token[]]> = [
    ['primary', [colour('primary'), colour('primary-hover'), colour('primary-active'), text('primary-foreground')]],
    ['accent', [colour('accent'), line('accent-line'), text('accent-foreground')]],
    [
        'surfaces',
        [
            colour('background'),
            colour('card'),
            colour('popover'),
            colour('muted'),
            colour('secondary'),
            colour('overlay'),
        ],
    ],
    ['text', [text('foreground'), text('subtle-foreground'), text('muted-foreground'), text('faint-foreground')]],
    ['text on a surface', [text('card-foreground'), text('popover-foreground'), text('secondary-foreground')]],
    ['lines', [line('border'), line('input'), colour('ring', 'ring-ring')]],
    [
        'side',
        [
            colour('sidebar'),
            text('sidebar-foreground'),
            colour('sidebar-accent'),
            text('sidebar-accent-foreground'),
            line('sidebar-border'),
            colour('sidebar-ring', 'ring-sidebar-ring'),
        ],
    ],
    tone('success'),
    tone('warning'),
    tone('destructive'),
    tone('info'),
    tone('smoke'),
    tone('neutral'),
    ['charts', Array.from({ length: 8 }, (_, index) => colour(`chart-${index + 1}`))],
    ['chart lines', [line('chart-grid'), line('chart-axis'), text('chart-label')]],
];

// From here on the classes are written out whole: Tailwind makes only the ones it can read in the source
export const RADII: Token[] = [
    ...['rounded-sm', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl'].map((className) => ({
        className,
        css: `var(--${className.replace('rounded', 'radius')}, ${radiusRule(className)})`,
    })),
    { className: 'rounded-full', css: 'var(--radius-full, 9999px)' },
];

const reads = (className: string, variable: string): Token => ({ className, css: `var(${variable})` });
export const SHADOWS = ['shadow-xs', 'shadow-sm', 'shadow-md', 'shadow-lg', 'shadow-xl'].map((name) =>
    reads(name, `--${name}`),
);
export const SPACES = ['p-section', 'p-card', 'p-element'].map((name) => reads(name, `--spacing-${name.slice(2)}`));
export const FACES = [
    reads('font-heading', '--font-heading'),
    reads('font-sans', '--font-body'),
    reads('font-mono', '--font-mono'),
    reads('font-handwriting', '--font-handwriting'),
];
export const SPEEDS = ['duration-fast', 'duration-normal', 'duration-slow'].map((name) => reads(name, `--${name}`));
export const CURVES = [
    reads('ease-theme', '--ease'),
    reads('ease-theme-enter', '--ease-enter'),
    reads('ease-theme-exit', '--ease-exit'),
    reads('ease-spring', '--ease-spring'),
];

/** The steps of the type scale. A theme that sets none of them gets the size after the comma. */
export const SIZES: Token[] = Object.entries({
    'text-xs': '0.75rem',
    'text-sm': '0.875rem',
    'text-base': '1rem',
    'text-lg': '1.125rem',
    'text-xl': '1.25rem',
    'text-2xl': '1.5rem',
    'text-3xl': '1.875rem',
    'text-4xl': '2.25rem',
    'text-5xl': '3rem',
    'text-6xl': '3.75rem',
    'text-7xl': '4.5rem',
    'text-8xl': '6rem',
    'text-9xl': '8rem',
}).map(([className, size]) => ({ className, css: `var(--${className}, ${size})` }));

export const ANIMATIONS: Token[] = [
    { className: 'animate-page-in', css: 'page-in var(--duration-slow) var(--ease-enter) both' },
    { className: 'animate-accordion-down', css: 'accordion-down var(--duration-normal) var(--ease)' },
    { className: 'animate-accordion-up', css: 'accordion-up var(--duration-normal) var(--ease)' },
    { className: 'animate-shimmer', css: 'shimmer 1.4s linear infinite' },
    { className: 'animate-live', css: 'live 2.4s var(--ease) infinite' },
    { className: 'animate-caret-blink', css: 'caret-blink 1.25s ease-out infinite' },
];

/** What a piece of CSS comes to where `read` looks: a variable that is not set gives way to what follows its comma. */
export function resolveCss(css: string, read: (variable: string) => string): string {
    const one = /^var\((--[\w-]+)(?:, (.+))?\)$/.exec(css);
    if (one) return read(one[1]) || (one[2] ? resolveCss(one[2], read) : '');
    return css.replace(/var\((--[\w-]+)\)/g, (_, variable: string) => read(variable));
}
