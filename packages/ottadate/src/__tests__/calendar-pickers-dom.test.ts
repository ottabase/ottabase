/**
 * @ottabase/ottadate — DOM tests for the calendar pickers: the shell they share, the keyboard, the range's line and the
 * time.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatePicker } from '../pickers/DatePicker';
import { createDateRangePicker } from '../pickers/DateRangePicker';
import { createDateTimePicker } from '../pickers/DateTimePicker';

const JAN_10 = 1736467200; // Jan 10 2025 00:00 UTC, a Friday
const DAY = 86_400;

let container: HTMLElement;
beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
});
afterEach(() => document.body.replaceChildren());

const $ = <T extends HTMLElement>(selector: string) => container.querySelector<T>(selector)!;
const $$ = (selector: string) => [...container.querySelectorAll<HTMLElement>(selector)];
const day = (n: number, slot = 'month') =>
    $$(`[data-slot="${slot}"] .ottadate-day:not(.ottadate-day--outside)`).find((d) => d.textContent === String(n))!;
const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
const focused = () => (document.activeElement as HTMLElement).getAttribute('aria-label');

describe('the shell', () => {
    it('opens on the chosen day, closes on Escape and gives the focus back', () => {
        createDatePicker(container, { timezone: 'UTC', value: JAN_10 });
        $('.ottadate-trigger').click();
        expect(focused()).toBe('Friday, January 10, 2025');

        const outer = vi.fn();
        document.addEventListener('keydown', outer);
        press(document.activeElement!, 'Escape');
        document.removeEventListener('keydown', outer);
        expect($('.ottadate-popover').style.display).toBe('none');
        expect(document.activeElement).toBe($('.ottadate-trigger'));
        // A dialog around the picker must not close with it
        expect(outer).not.toHaveBeenCalled();
    });

    it('keeps the clear button out of the trigger, and does nothing while disabled', () => {
        const onChange = vi.fn();
        const picker = createDatePicker(container, { timezone: 'UTC', value: JAN_10, onChange });
        expect($('.ottadate-trigger').querySelector('button')).toBeNull();
        picker.setOptions({ disabled: true });
        $('.ottadate-trigger-clear').click();
        expect(onChange).not.toHaveBeenCalled();
        picker.setOptions({ disabled: false });
        $('.ottadate-trigger-clear').click();
        expect(onChange).toHaveBeenCalledWith(null);
    });

    it("writes the date the locale's way unless a format is given", () => {
        createDatePicker(container, { timezone: 'UTC', value: JAN_10, locale: 'de-DE' });
        expect($('.ottadate-trigger-text').textContent).toBe('10.01.2025');
        container.replaceChildren();
        createDatePicker(container, { timezone: 'UTC', value: JAN_10, locale: 'de-DE', displayFormat: 'yyyy-MM-dd' });
        expect($('.ottadate-trigger-text').textContent).toBe('2025-01-10');
    });
});

describe('the keyboard', () => {
    it('walks days, weeks and months, turning the page when it has to', () => {
        createDatePicker(container, { timezone: 'UTC', inline: true, value: JAN_10 });
        day(10).focus();
        for (const [key, label] of [
            ['ArrowRight', 'Saturday, January 11, 2025'],
            ['ArrowDown', 'Saturday, January 18, 2025'],
            ['Home', 'Monday, January 13, 2025'],
            ['End', 'Sunday, January 19, 2025'],
            ['PageDown', 'Wednesday, February 19, 2025'],
            ['ArrowUp', 'Wednesday, February 12, 2025'],
        ]) {
            press(document.activeElement!, key);
            expect(focused()).toBe(label);
        }
        press(document.activeElement!, 'PageUp', { shiftKey: true });
        expect(focused()).toBe('Monday, February 12, 2024');
    });

    it('stops at the edge, where days cannot be picked', () => {
        createDatePicker(container, { timezone: 'UTC', inline: true, value: JAN_10, minDate: JAN_10 });
        expect((day(9) as HTMLButtonElement).disabled).toBe(true);
        day(10).focus();
        press(document.activeElement!, 'ArrowLeft');
        expect(focused()).toBe('Friday, January 10, 2025');
    });
});

describe('the range', () => {
    const inked = () => $$('.ottadate-line--on').length;

    it('draws one line from the first day to the last, a piece for each week', () => {
        createDateRangePicker(container, {
            timezone: 'UTC',
            inline: true,
            value: { start: JAN_10, end: JAN_10 + 10 * DAY },
        });
        expect($$('.ottadate-day--range-start').map((d) => d.textContent)).toEqual(['10']);
        expect($$('.ottadate-day--range-end').map((d) => d.textContent)).toEqual(['20']);
        expect($$('.ottadate-day--range-middle')).toHaveLength(9);
        expect(inked()).toBe(3); // Fri 10 to Sun 12, a whole week, Mon 20
        expect($('.ottadate-range-count').textContent).toBe('11 days');
    });

    it('follows the pointer while the last day is being chosen, and sorts the two', () => {
        const onChange = vi.fn();
        createDateRangePicker(container, {
            timezone: 'UTC',
            inline: true,
            value: { start: JAN_10, end: null },
            onChange,
        });
        day(20, 'left').click();
        expect($('.ottadate-range-count').textContent).toBe('Now the last day');
        day(15, 'left').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        expect($('.ottadate-range-count').textContent).toBe('6 days');
        expect($$('.ottadate-day--range-loose').map((d) => d.textContent)).toEqual(['15']);
        expect(onChange).not.toHaveBeenCalled();
        day(15, 'left').click();
        expect(onChange).toHaveBeenCalledWith({ start: JAN_10 + 5 * DAY, end: JAN_10 + 10 * DAY });
    });

    it('waits for Apply with presets, and Cancel goes back', () => {
        const onChange = vi.fn();
        const start = new Date(2025, 0, 6);
        const picker = createDateRangePicker(container, {
            timezone: 'UTC',
            value: { start: JAN_10, end: JAN_10 + DAY },
            presets: [{ label: 'A week', range: () => ({ start, end: new Date(2025, 0, 13) }) }],
            onChange,
        });
        const button = (text: string) => $$('button').find((b) => b.textContent === text)!;
        picker.open();
        button('A week').click();
        button('Cancel').click();
        expect(onChange).not.toHaveBeenCalled();
        expect(picker.getValue()).toEqual({ start: JAN_10, end: JAN_10 + DAY });
        picker.open();
        button('A week').click();
        button('Apply').click();
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(picker.isOpen()).toBe(false);
    });
});

describe('the time', () => {
    it('moves along the day and reports when it is let go', () => {
        const onChange = vi.fn();
        createDateTimePicker(container, { timezone: 'UTC', inline: true, value: JAN_10, onChange });
        const line = $<HTMLInputElement>('.ottadate-timeline-input');
        line.value = String(14 * 60 + 34);
        line.dispatchEvent(new Event('input', { bubbles: true }));
        expect($$('.ottadate-time-input').map((i) => (i as HTMLInputElement).value)).toEqual(['14', '30']);
        expect(onChange).not.toHaveBeenCalled();
        line.dispatchEvent(new Event('change', { bubbles: true }));
        expect(onChange).toHaveBeenCalledWith(JAN_10 + 14.5 * 3600);
    });

    it('steps a typed time by minuteStep and goes round', () => {
        createDateTimePicker(container, { timezone: 'UTC', inline: true, value: JAN_10 + 55 * 60, minuteStep: 5 });
        const [, minute] = $$('.ottadate-time-input') as HTMLInputElement[];
        press(minute, 'ArrowUp');
        expect(minute.value).toBe('00');
        press(minute, 'ArrowDown');
        expect(minute.value).toBe('55');
    });
});

describe('limits, and what the app was told', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2025-01-10T08:00:00Z'));
    });
    afterEach(() => vi.useRealTimers());
    const footer = (text: string) =>
        $$('.ottadate-footer button').find((b) => b.textContent === text) as HTMLButtonElement;

    it('gives the keyboard to the first day that can be picked', () => {
        createDatePicker(container, { timezone: 'UTC', minDate: JAN_10 + 3 * DAY });
        $('.ottadate-trigger').click();
        expect(focused()).toBe('Monday, January 13, 2025');
        expect($$('.ottadate-day[tabindex="0"]')).toHaveLength(1);
    });

    it('stops a page of months at the last day there is', () => {
        createDatePicker(container, { timezone: 'UTC', value: JAN_10 + 15 * DAY, maxDate: JAN_10 + 41 * DAY });
        $('.ottadate-trigger').click();
        press(document.activeElement!, 'PageDown');
        expect(focused()).toBe('Thursday, February 20, 2025');
    });

    it('does not offer today or now outside the limits', () => {
        const onChange = vi.fn();
        const limits = { timezone: 'UTC', inline: true, minDate: JAN_10 + 3 * DAY, onChange } as const;
        createDatePicker(container, limits);
        expect(footer('Today').disabled).toBe(true);
        container.replaceChildren();
        createDateTimePicker(container, limits);
        expect(footer('Now').disabled).toBe(true);
        // A time set before any day goes to the nearest day that may be picked
        $$('.ottadate-timeline-mark')[1].click();
        expect(onChange).toHaveBeenLastCalledWith(JAN_10 + 3 * DAY + DAY / 2);
        container.replaceChildren();
        createDatePicker(container, { timezone: 'UTC', inline: true });
        expect(footer('Today').disabled).toBe(false);
    });

    it.each(['with presets', 'without'])('shows only a range the app was told of, %s', (kind) => {
        const onChange = vi.fn();
        createDateRangePicker(container, {
            timezone: 'UTC',
            value: { start: JAN_10, end: JAN_10 + 2 * DAY },
            presets:
                kind === 'with presets'
                    ? [{ label: 'Today', range: () => ({ start: new Date(), end: new Date() }) }]
                    : undefined,
            onChange,
        });
        const before = $('.ottadate-trigger-text').textContent;
        $('.ottadate-trigger').click();
        day(20, 'left').click();
        if (kind === 'with presets') day(24, 'left').click();
        expect($('.ottadate-trigger-text').textContent).not.toBe(before);
        press(day(20, 'left'), 'Escape');
        expect(onChange).not.toHaveBeenCalled();
        expect($('.ottadate-trigger-text').textContent).toBe(before);
    });

    it('stays empty when it was cleared in the panel and then closed', () => {
        createDateRangePicker(container, { timezone: 'UTC', value: { start: JAN_10, end: JAN_10 + DAY } });
        $('.ottadate-trigger').click();
        footer('Clear').click();
        press($('.ottadate-day'), 'Escape');
        expect($('.ottadate-trigger-text').textContent).toBe('Select a range');
    });
});

describe('the month and year choosers by keyboard', () => {
    it('keeps the focus in the panel all the way, and Escape goes back to the field', () => {
        createDatePicker(container, { timezone: 'UTC', value: JAN_10 });
        $('.ottadate-trigger').click();
        $('.ottadate-header-title').click();
        $('.ottadate-header-title').click();
        const year = $('.ottadate-year-cell[tabindex="0"]');
        expect(year.textContent).toBe('2025');
        year.focus();
        press(year, 'ArrowRight');
        expect(document.activeElement!.textContent).toBe('2026');
        (document.activeElement as HTMLElement).click();
        expect(document.activeElement!.textContent).toBe('Jan');
        (document.activeElement as HTMLElement).click();
        expect(focused()).toBe('Thursday, January 1, 2026');
        press(document.activeElement!, 'Escape');
        expect(document.activeElement).toBe($('.ottadate-trigger'));
    });

    it('has a name, and closes when Tab goes on to the next field', () => {
        createDatePicker(container, { timezone: 'UTC', value: JAN_10 });
        const next = document.createElement('input');
        document.body.appendChild(next);
        $('.ottadate-trigger').click();
        expect($('[role="dialog"]').getAttribute('aria-label')).toBe('Choose a date');
        next.focus();
        expect($('.ottadate-popover').style.display).toBe('none');
        expect(document.activeElement).toBe(next);
    });
});
