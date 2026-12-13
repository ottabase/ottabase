import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MediaViewerItem } from '../../types';
import { MediaLightbox } from '../MediaLightbox';

// Issue #237: with showMetadata off, the grid should not keep a column for the missing details panel.
// jsdom does not lay out, so this checks the declared tracks against the drawn children; widths need a browser.

const photo: MediaViewerItem = {
    id: 'photo-1',
    url: 'https://example.com/one.jpg',
    originalName: 'one.jpg',
    mediaKind: 'image',
    width: 1600,
    height: 900,
};

function renderLightbox(showMetadata: boolean) {
    return render(
        <MediaLightbox
            items={[photo]}
            activeIndex={0}
            isOpen
            showMetadata={showMetadata}
            onClose={vi.fn()}
            onPrevious={vi.fn()}
            onNext={vi.fn()}
            onSelectIndex={vi.fn()}
        />,
    );
}

/** The grid that lays out the media area (and the details panel when shown). */
function mediaGrid(): HTMLElement {
    const image = document.querySelector('[data-medialightbox] img');
    const grid = image?.parentElement?.closest<HTMLElement>('[class*="grid-cols-"]');
    if (!grid) throw new Error('no media grid found');
    return grid;
}

/** Splits a track list on top-level separators, ignoring those inside parentheses. */
function countTracks(list: string, separator: RegExp): number {
    let depth = 0;
    let count = 1;
    for (const char of list.trim()) {
        if (char === '(') depth += 1;
        else if (char === ')') depth -= 1;
        else if (depth === 0 && separator.test(char)) count += 1;
    }
    return count;
}

/** Column tracks the grid declares from the md breakpoint up (md token, else the base token, else inline style). */
function declaredTracksAtMd(grid: HTMLElement): number {
    const tokens = grid.className.split(/\s+/);
    const value = (prefix: string) =>
        tokens
            .map((token) => token.match(/^(?:([a-z0-9]+):)?grid-cols-(.+)$/))
            .find((match) => match && (match[1] ?? '') === prefix)?.[2];
    const token = value('md') ?? value('');
    if (token) {
        if (/^\d+$/.test(token)) return Number(token);
        const arbitrary = token.match(/^\[(.+)\]$/);
        if (arbitrary) return countTracks(arbitrary[1], /_/);
    }
    const inline = grid.style.gridTemplateColumns.replace(/\s+/g, ' ').trim();
    return inline ? countTracks(inline, / /) : 1;
}

describe('MediaLightbox metadata column (#237)', () => {
    it('should declare only the media track when showMetadata is false', () => {
        renderLightbox(false);
        const grid = mediaGrid();

        expect(grid.querySelector('aside')).toBeNull();
        expect(grid.children).toHaveLength(1);
        expect(declaredTracksAtMd(grid)).toBe(grid.children.length);
    });

    // Green on purpose: the two-column layout is right when the panel is drawn.
    it('should declare a track for the media and one for the details panel when showMetadata is true', () => {
        renderLightbox(true);
        const grid = mediaGrid();

        expect(grid.querySelector(':scope > aside')).not.toBeNull();
        expect(grid.children).toHaveLength(2);
        expect(declaredTracksAtMd(grid)).toBe(grid.children.length);
    });
});
