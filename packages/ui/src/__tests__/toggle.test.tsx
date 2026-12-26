// A toggle on its own reads as a control; inside a default group it is a segment on the group's track.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Toggle } from '../../components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '../../components/ui/toggle-group';

describe('Toggle variants', () => {
    it('gives a standalone toggle a hover fill and the brand fill when pressed, not the segment lift', () => {
        render(<Toggle defaultPressed>Bold</Toggle>);
        const toggle = screen.getByRole('button', { name: 'Bold' });
        expect(toggle).toHaveAttribute('data-variant', 'default');
        expect(toggle.className).toContain('data-[state=on]:bg-accent');
        expect(toggle.className).not.toContain('data-[state=on]:bg-card');
        // As tall as a field, and as a whole default segmented control (a segment and the track around it)
        expect(toggle.className).toMatch(/(^| )h-\(--control\)( |$)/);
    });

    it('makes the items of a default group segments, and keeps an outline group outlined', () => {
        const { rerender } = render(
            <ToggleGroup type="single" defaultValue="a">
                <ToggleGroupItem value="a">A</ToggleGroupItem>
            </ToggleGroup>,
        );
        expect(screen.getByRole('radio', { name: 'A' })).toHaveAttribute('data-variant', 'segment');
        // One choice, one marker: the lifted tile slides between the segments, so the segment itself stays clear
        expect(document.querySelector('[data-slot="glide-marker"][data-variant="tile"]')).not.toBeNull();
        expect(screen.getByRole('radio', { name: 'A' }).className).toContain('data-[state=on]:bg-transparent');
        expect(screen.getByRole('radio', { name: 'A' }).className).toContain('h-[calc(var(--control)-6px)]');

        rerender(
            <ToggleGroup type="single" variant="outline" defaultValue="a">
                <ToggleGroupItem value="a">A</ToggleGroupItem>
            </ToggleGroup>,
        );
        expect(screen.getByRole('radio', { name: 'A' })).toHaveAttribute('data-variant', 'outline');
    });
});
