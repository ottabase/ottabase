import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ColourPanel } from '../panels/ColourPanel';
import { MotionPanel, curvePath, ms } from '../panels/MotionPanel';
import { PointerPanel, cursorShown, svgProblem } from '../panels/PointerPanel';
import { ShapePanel } from '../panels/ShapePanel';
import { changedParts, type KitDraft, type Studio } from '../studio';
import {
    channelsToHex,
    mergeOverPreset,
    presetOf,
    readCategory,
    themeOf,
    writeOver,
    type Scheme,
    type Tokens,
} from '../tokens';

beforeAll(() => {
    Element.prototype.scrollIntoView ??= () => {};
});

const last: { tokens: Tokens } = { tokens: {} };

/** A panel in a studio of its own, so an edit comes back the way it does on the page. */
function Harness({
    start = {},
    presetId = 'verdant',
    play = () => {},
    children,
}: {
    start?: Tokens;
    presetId?: string | null;
    play?: () => void;
    children: (studio: Studio) => React.ReactNode;
}) {
    const [tokens, setTokens] = useState(start);
    const [scheme, setScheme] = useState<Scheme>('light');
    last.tokens = tokens;
    const effective = mergeOverPreset(tokens, presetId);
    return children({
        tokens,
        effective,
        themes: { light: themeOf(effective, 'light'), dark: themeOf(effective, 'dark') },
        preset: presetOf({ themePresetId: presetId }, tokens),
        parent: null,
        scheme,
        setScheme,
        write: (key, scope, value) => setTokens((now) => writeOver(now, presetId, key, scope, value)),
        edit: (change) => setTokens(change),
        tryOn: () => {},
        play,
    });
}

const read = <T,>(key: string, scheme: Scheme = 'light') => readCategory<T>(last.tokens, key, scheme);

describe('colour', () => {
    const colours = (scheme: Scheme) => read<Record<string, string>>('color', scheme)!;

    it('repaints both schemes from one hex, and the dark one stays readable', () => {
        render(<Harness>{(studio) => <ColourPanel studio={studio} />}</Harness>);
        fireEvent.change(screen.getByRole('textbox', { name: 'Brand colour as hex' }), {
            target: { value: '#c2410c' },
        });
        expect(channelsToHex(colours('light').primary)).toBe('#c2410c');
        expect(colours('dark').primary).toMatch(/^17\./);
        expect(colours('dark').primary).not.toBe(colours('light').primary);
    });

    it('leaves the dark one alone once it no longer follows', () => {
        render(<Harness>{(studio) => <ColourPanel studio={studio} />}</Harness>);
        fireEvent.click(screen.getByRole('switch', { name: 'The dark one follows' }));
        fireEvent.change(screen.getByRole('textbox', { name: 'Brand colour as hex' }), {
            target: { value: '#c2410c' },
        });
        expect(colours('dark').primary).toBe('155 54% 47%');
    });

    it('says when a label cannot be read and offers a colour that can', () => {
        const start = { color: { light: { primary: '48 96% 53%', 'primary-foreground': '0 0% 100%' }, dark: {} } };
        render(<Harness start={start}>{(studio) => <ColourPanel studio={studio} />}</Harness>);
        const row = screen.getByText('The label on a button').closest('li')!;
        expect(within(row).getByText('Not for text')).toBeInTheDocument();
        fireEvent.click(within(row).getByRole('button', { name: /^Use #/ }));
        expect(within(row).getByText('Any text')).toBeInTheDocument();
    });

    it('goes back to the preset', () => {
        render(<Harness>{(studio) => <ColourPanel studio={studio} />}</Harness>);
        expect(screen.queryByRole('button', { name: 'Back to Verdant' })).toBeNull();
        fireEvent.change(screen.getByRole('textbox', { name: 'Brand colour as hex' }), {
            target: { value: '#c2410c' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Back to Verdant' }));
        expect(colours('light').primary).toBe('157 82% 26%');
    });
});

describe('shape', () => {
    it('changes the corner of a kit whose shadows are set per scheme', () => {
        render(<Harness>{(studio) => <ShapePanel studio={studio} />}</Harness>);
        fireEvent.click(screen.getByRole('radio', { name: '24' }));
        expect(last.tokens.radius).toBe('1.5rem');
        expect(screen.getByRole('radio', { name: '24' })).toBeChecked();
    });

    it('edits one scheme when the dark is its own', () => {
        render(<Harness>{(studio) => <ShapePanel studio={studio} />}</Harness>);
        fireEvent.click(screen.getByRole('switch', { name: 'Different in the dark' }));
        fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
        fireEvent.click(screen.getByRole('radio', { name: 'Square' }));
        expect(last.tokens.radius).toEqual({ light: '0.75rem', dark: '0' });
    });
});

const MOTION = {
    motion: {
        durationFast: '120ms',
        durationNormal: '240ms',
        durationSlow: '600ms',
        easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
        easingEnter: 'linear',
    },
};
const runners = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-runner]')];

describe('motion', () => {
    const show = (start: Tokens = MOTION, play?: () => void) =>
        render(
            <Harness start={start} play={play}>
                {(studio) => <MotionPanel studio={studio} />}
            </Harness>,
        );

    it('races the three speeds together, each for as long as it says', () => {
        const { container } = show();
        expect(runners(container).map((runner) => /([\d.]+)ms/.exec(runner.style.animation)?.[1])).toEqual([
            '120',
            '240',
            '600',
        ]);
        for (const speed of ['120ms', '240ms', '600ms']) expect(screen.getByText(speed)).toBeInTheDocument();
    });

    it('draws a curve as it is: a spring leaves the square, a straight line is straight', () => {
        expect(curvePath('cubic-bezier(0.34, 1.56, 0.64, 1)')).toContain('C 34 -56');
        expect(curvePath('linear')).toBe('M0 100 L100 0');
        show();
        expect(screen.getByRole('radio', { name: 'Spring' })).toBeChecked();
        fireEvent.click(screen.getByRole('radio', { name: 'Arriving' }));
        expect(screen.getByRole('radio', { name: 'Straight' })).toBeChecked();
    });

    it('stands still and locks its controls when motion is off, by either flag', () => {
        for (const off of [{ disabled: { motion: true } }, { motion: { disableAnimations: true } }]) {
            const { container, unmount } = show(off);
            const lock = container.querySelector('fieldset')!;
            const toggle = screen.getByRole('switch', { name: 'Let things move' });
            expect(lock.disabled).toBe(true);
            expect(lock.contains(toggle)).toBe(false);
            for (const runner of runners(container)) expect(runner.style.animation).toContain('0ms');
            fireEvent.click(toggle);
            expect(container.querySelector('fieldset')!.disabled).toBe(false);
            unmount();
        }
    });

    it('plays again on the panel and in the preview', () => {
        const play = vi.fn();
        const { container } = show(MOTION, play);
        const before = runners(container)[0];
        fireEvent.click(screen.getByRole('button', { name: 'Play it' }));
        // A fresh node is what starts a CSS animation over
        expect(runners(container)[0]).not.toBe(before);
        expect(play).toHaveBeenCalledOnce();
    });

    it('reads seconds and milliseconds', () => {
        expect([ms('0.2s', 1), ms('150ms', 1), ms(undefined, 7)]).toEqual([200, 150, 7]);
    });
});

const CURSORS = {
    cursors: { default: 'registry:arrow-azure', pointer: 'registry:hand-azure', grab: 'registry:hand-emerald' },
};

describe('cursors', () => {
    const show = (start: Tokens = CURSORS) =>
        render(<Harness start={start}>{(studio) => <PointerPanel studio={studio} />}</Harness>);
    const pad = () => screen.getByRole('group', { name: 'Try the cursors' });

    it('says for every state whether it is the kit’s cursor or the browser’s', () => {
        show();
        const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
        expect(rows).toHaveLength(10);
        expect(rows[1]).toContain('hand-azure');
        expect(rows[8]).toContain('The browser’s own');
    });

    it('names the cursor under the pointer, and carries while it is held', () => {
        show();
        const target = within(pad()).getByTestId('grab');
        const atRest = target.style.cursor;
        fireEvent.pointerEnter(target);
        expect(within(pad()).getByText('Can be picked up: hand-emerald')).toBeInTheDocument();
        fireEvent.pointerDown(target);
        expect(within(pad()).getByText(/^Being carried/)).toBeInTheDocument();
        expect(target.style.cursor).not.toBe(atRest);
        fireEvent.pointerUp(target);
        expect(target.style.cursor).toBe(atRest);
        fireEvent.pointerLeave(pad());
        expect(within(pad()).getByText('Move in to try them')).toBeInTheDocument();
    });

    it('writes the browser’s own by name, so a parent’s does not come back', () => {
        show();
        fireEvent.click(screen.getByRole('button', { name: 'Use the browser’s for all' }));
        expect(read<Record<string, string>>('cursors')).toMatchObject({
            default: 'auto',
            pointer: 'pointer',
            wait: 'wait',
        });
        expect(screen.queryByRole('button', { name: 'Use the browser’s for all' })).toBeNull();
    });

    it('refuses a drawing that could run something', () => {
        expect(svgProblem('<svg><path d="M0 0"/></svg>')).toBeNull();
        expect(svgProblem('<svg onload="x()"></svg>')).toMatch(/event handler/);
        expect(svgProblem('<svg><script>1</script></svg>')).toMatch(/script/);
        expect(svgProblem('hello')).toMatch(/<svg/);
        expect(cursorShown('help', undefined)).toMatchObject({ css: 'help', themed: false });
    });
});

describe('what the save bar says', () => {
    const base: KitDraft = {
        name: 'A',
        brandName: 'A',
        tagline: '',
        parentBrandKitId: null,
        tokensJson: '{"radius":"1rem"}',
        themePresetId: 'verdant',
        defaultColorScheme: 'system',
        allowDarkModeToggle: true,
        customCss: '',
        hideOttabaseBranding: false,
    };

    it('names the parts that moved, not the JSON', () => {
        const after = { ...base, tokensJson: '{\n "radius": "2rem", "motion": {}, "zIndex": {} }', customCss: 'a{}' };
        expect(changedParts(base, after)).toEqual(['shape', 'motion', 'other tokens', 'CSS']);
    });

    it('is quiet when only the spacing of the JSON moved', () => {
        expect(changedParts(base, { ...base, tokensJson: '{ "radius": "1rem" }' })).toEqual([]);
    });
});
