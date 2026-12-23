import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChoiceTile, ChoiceTiles, IconTips, LoadFailed, SetupStep, SetupSteps, Verdict } from '../../components/ui';

describe('LoadFailed', () => {
    it('says what is missing, why, and offers another try only when there is one', () => {
        const retry = vi.fn();
        const { rerender } = render(<LoadFailed what="The posts" reason="The server is away." onRetry={retry} />);
        expect(screen.getByRole('alert')).toHaveTextContent('The posts did not load');
        expect(screen.getByRole('alert')).toHaveTextContent('The server is away.');
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(retry).toHaveBeenCalledOnce();

        rerender(<LoadFailed what="The posts" />);
        expect(screen.queryByRole('button')).toBeNull();
    });
});

describe('Verdict', () => {
    it('is the heading under the title, and holds its place while the answer is on its way', () => {
        const { rerender, container } = render(<Verdict title="Mail goes out" loading />);
        expect(screen.queryByRole('heading')).toBeNull();
        expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
        rerender(<Verdict title="No mail goes out" tone="bad" />);
        expect(screen.getByRole('heading', { level: 2, name: 'No mail goes out' })).toHaveClass(
            'text-destructive-text',
        );
    });
});

describe('SetupSteps', () => {
    it('is an ordered list that says which steps are done', () => {
        const check = vi.fn();
        render(
            <SetupSteps title="Two steps" onCheck={check}>
                <SetupStep title="First" done />
                <SetupStep title="Second" />
            </SetupSteps>,
        );
        expect(screen.getByRole('region', { name: 'Two steps' })).toBeInTheDocument();
        expect(screen.getAllByRole('heading', { level: 3 }).map((step) => step.textContent)).toEqual([
            'First, done',
            'Second',
        ]);
        fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
        expect(check).toHaveBeenCalledOnce();
    });
});

describe('ChoiceTiles', () => {
    it('is a radio group: one is chosen, and a press chooses another', () => {
        const choose = vi.fn();
        render(
            <ChoiceTiles aria-label="Theme" value="a" onValueChange={choose}>
                <ChoiceTile value="a" title="Paper" picture={<i />} />
                <ChoiceTile value="b" title="Ink" picture={<i />} />
            </ChoiceTiles>,
        );
        expect(screen.getByRole('radio', { name: 'Paper' })).toBeChecked();
        fireEvent.click(screen.getByRole('radio', { name: 'Ink' }));
        expect(choose).toHaveBeenCalledWith('b');
    });
});

describe('IconTips', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const over = (el: Element) => {
        // jsdom has no PointerEvent of its own to carry the type
        const event = new Event('pointerover', { bubbles: true });
        Object.assign(event, { pointerType: 'mouse' });
        act(() => void el.dispatchEvent(event));
    };

    it('names the icon button the pointer rests on, in place of the title, and nothing else', () => {
        const { container } = render(
            <>
                <button data-size="icon-sm" aria-label="Delete the order" title="Delete the order" />
                <button data-size="icon" aria-label="More" aria-expanded="true" />
                <button data-size="default">Save</button>
                <IconTips />
            </>,
        );
        const tip = container.querySelector('[data-slot="icon-tip"]')!;
        const [bare, open, worded] = screen.getAllByRole('button');

        over(bare);
        expect(tip).not.toHaveAttribute('data-open');
        act(() => void vi.advanceTimersByTime(500));
        expect(tip).toHaveAttribute('data-open');
        expect(tip).toHaveTextContent('Delete the order');
        expect(bare).not.toHaveAttribute('title');
        expect(bare).toHaveAccessibleName('Delete the order');

        for (const other of [worded, open]) {
            over(other);
            act(() => void vi.advanceTimersByTime(500));
            expect(tip).not.toHaveAttribute('data-open');
        }
        over(bare);
        act(() => void vi.advanceTimersByTime(500));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(tip).not.toHaveAttribute('data-open');
    });
});
