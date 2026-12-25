import { DEFAULT_LAYOUT, type LayoutConfig } from '@ottabase/ottalayout';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { sayRuleChanges } from '../../BrandLayoutsPage';
import { FrameSheet } from '../FrameSheet';
import { RuleList } from '../RuleList';
import { BUILT_IN_FRAMES, headerStays, linksIn, ownFrame, sayFrame } from '../frame';
import { exampleOf, explain, judge, rulesOf, sayCover, toPath } from '../routes';

const rule = (pathPattern: string, priority = 0, layoutTemplateId = 'app-shell') => ({
    pathPattern,
    priority,
    layoutTemplateId,
    brandKitId: 'k',
});
const all = rule('/**');
const docs = rule('/docs/**', 10, 'docs');
const one = rule('/docs/start', 20, 'landing');

describe('which rule decides', () => {
    it('gives the page to the highest priority that matches, wherever it is in the list', () => {
        const { winners, states } = judge('/docs/start', [all, docs, one]);
        expect(winners).toEqual([one]);
        expect([all, docs, one].map((item) => states.get(item))).toEqual(['outranked', 'outranked', 'wins']);
    });

    it('covers a folder’s own page with /**, and one step with /*', () => {
        expect(judge('/docs', [docs]).winners).toEqual([docs]);
        expect(judge('/docs/a/b', [rule('/docs/*')]).winners).toEqual([]);
    });

    it('does not promise a winner between equals', () => {
        const twin = rule('/docs/*', 10);
        const { winners, states } = judge('/docs/start', [all, docs, twin]);
        expect(winners).toHaveLength(2);
        expect(states.get(twin)).toBe('tied');
        expect(explain('/docs/start', [all, docs, twin])).toMatch(/both match with priority 10, so either may win/);
    });

    it('says why', () => {
        expect(explain('/docs/a', [all, docs])).toBe(
            '/docs/** wins with priority 10. /** matches too, but it is at 0.',
        );
        expect(explain('/x', [all, docs])).toBe('/** is the only rule that matches.');
        expect(explain('/x', [docs])).toMatch(/^No rule matches/);
    });
});

describe('addresses', () => {
    it('reads a pasted link as the path the app sees', () => {
        expect(toPath('https://app.example.com/docs/a?tab=1#top')).toBe('/docs/a');
        expect(toPath(' docs ')).toBe('/docs');
        expect(toPath('')).toBe('/');
    });

    it('says what a pattern covers', () => {
        expect(sayCover('/**')).toBe('Every page.');
        expect(sayCover('/docs/**')).toBe('/docs and everything under it.');
        expect(sayCover('/docs/*')).toBe('Pages directly under /docs, not deeper.');
        expect(sayCover('/docs')).toBe('This one page.');
        expect(sayCover('docs')).toMatch(/Start with a slash/);
    });

    it('offers an address its own pattern matches', () => {
        for (const pattern of ['/**', '/docs/**', '/a/*/b', '/login']) {
            expect(judge(exampleOf(pattern), [rule(pattern)]).winners).toHaveLength(1);
        }
    });

    it('reads the rules in both shapes the brand API sends', () => {
        const short = rulesOf({ kit: 'k', routes: [['/docs/**', 'docs', 10]] });
        expect(short).toEqual([rule('/docs/**', 10, 'docs')]);
        expect(rulesOf({ routeMappings: [all], kit: 'k', routes: [] })).toEqual([all]);
    });
});

describe('frames', () => {
    const frame = (change: Partial<LayoutConfig>): LayoutConfig => ({ ...DEFAULT_LAYOUT, ...change });

    it('puts the links where the shell puts them, and nowhere when there is no place', () => {
        expect(linksIn(frame({ header: 'topbar', navigation: 'topbar' }))).toBe('header');
        expect(linksIn(frame({ header: 'none', navigation: 'topbar' }))).toBe('nowhere');
        expect(linksIn(frame({ header: 'sidebar', navigation: 'topbar' }))).toBe('nowhere');
        expect(linksIn(frame({ header: 'none', navigation: 'sidebar' }))).toBe('rail');
    });

    it('leaves the width out when the side decides it', () => {
        expect(sayFrame(frame({ navigation: 'sidebar', contentWidth: 'md' }))).toBe('Links down the side, footer');
        expect(sayFrame(frame({ navigation: 'topbar', contentWidth: 'md', footer: false }))).toBe(
            'Links in the header, 1024 px',
        );
    });

    it('keeps a header in place unless the frame says otherwise', () => {
        for (const header of ['minimal', 'topbar'] as const) {
            expect(headerStays(frame({ header }))).toBe(true);
            expect(headerStays(frame({ header, headerSticky: false }))).toBe(false);
        }
        expect(headerStays(frame({ header: 'none' }))).toBe(false);
    });

    it('has every built-in frame, and completes a frame made here from the one it started from', () => {
        expect(BUILT_IN_FRAMES).toHaveLength(10);
        const own = ownFrame({ id: 't1', name: 'Shop', componentKey: 'landing', config: { footer: false } });
        expect(own).toMatchObject({ own: true, base: 'landing', config: { footer: false, density: 'spacious' } });
    });
});

describe('the list', () => {
    it('marks the row that decides and tells what is wrong with one', () => {
        render(
            <RuleList
                address="/docs/a"
                rows={[
                    { rule: all, key: 'a', frame: 'App shell', kit: 'Default' },
                    { rule: docs, key: 'b', frame: 'Docs', kit: 'Default', problem: 'Its kit was deleted.' },
                ]}
            />,
        );
        const [first, second] = screen.getAllByRole('listitem');
        expect(first).toHaveAttribute('aria-current', 'true');
        expect(first).toHaveTextContent('/docs/**Wins');
        expect(first).toHaveTextContent('Its kit was deleted.');
        expect(second).toHaveTextContent('Matches, outranked');
    });

    it('counts what changed since the last save', () => {
        expect(sayRuleChanges([all, docs], [all, docs])).toEqual([]);
        expect(sayRuleChanges([all, docs], [all, { ...docs, priority: 5 }, one])).toEqual(['1 changed rule', '1 new']);
        expect(sayRuleChanges([all, docs], [])).toEqual(['2 deleted rules']);
    });
});

describe('a frame that was not saved', () => {
    it('keeps the sheet and what was typed, says why in it, and takes a second press', () => {
        const onSave = vi.fn();
        const sheet = (problem: string | null) => (
            <FrameSheet
                frame={BUILT_IN_FRAMES[0]!}
                isNew
                taken={[]}
                saving={false}
                problem={problem}
                onClose={vi.fn()}
                onSave={onSave}
            />
        );
        // What an earlier sheet was told is not this one's problem
        const { rerender } = render(sheet('An older reason.'));
        expect(screen.queryByText('An older reason.')).toBeNull();
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Shop' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create frame' }));
        rerender(sheet('The database did not answer.'));
        expect(screen.getByText('The database did not answer.')).toBeTruthy();
        expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Shop');
        fireEvent.click(screen.getByRole('button', { name: 'Create frame' }));
        expect(onSave).toHaveBeenCalledTimes(2);
        expect(onSave.mock.calls[1]?.[0]).toBe('Shop');
    });
});
