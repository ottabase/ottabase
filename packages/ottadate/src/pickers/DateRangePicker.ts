/**
 * @ottabase/ottadate — DateRangePicker
 *
 * Framework-agnostic date range picker. Two months side by side (one on a phone) and the range as one band between its
 * two days: light while you are choosing, whole when it is chosen.
 * Optionally supports a list of presets with an Apply/Cancel flow (see `presets` option).
 *
 * Getter/setter works with UTC unix timestamps by default.
 *
 * Usage:
 *   // Basic (auto-apply on selection)
 *   const picker = OttaDate.createDateRangePicker(container, {
 *       value: { start: 1704067200, end: 1704672000 },
 *       onChange: (range) => console.log(range),
 *   });
 *
 *   // With presets + Apply/Cancel
 *   import { getDefaultRangePresets } from '@ottabase/ottadate';
 *   const picker = OttaDate.createDateRangePicker(container, {
 *       presets: getDefaultRangePresets(),
 *       onChange: (range) => console.log(range),
 *   });
 */

import { toZonedTime } from 'date-fns-tz';
import type { DateRange, DateRangePickerInstance, DateRangePickerOptions } from '../core/types';
import {
    formatDisplay,
    fromDate,
    getIntlLocale,
    getMonthNames,
    isBefore,
    isSameDay,
    resolveConfig,
    resolveTimezone,
    toDate,
} from '../core/utils';
import { focusDay, isOut, monthGrid, navButton, rememberMonths } from '../dom/calendar';
import { btn, canMove, div, span } from '../dom/helpers';
import { createShell } from '../dom/shell';

const month = (date: Date, by = 0) => new Date(date.getFullYear(), date.getMonth() + by, 1);
const monthsBetween = (a: Date, b: Date) => (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());

export function createDateRangePicker(
    container: HTMLElement,
    options: DateRangePickerOptions = {},
): DateRangePickerInstance {
    let config = resolveConfig({
        placeholder: 'Select a range',
        startPlaceholder: 'Start date',
        endPlaceholder: 'End date',
        allowSameDay: true,
        ...options,
    });

    const tz = resolveTimezone(config.timezone!);
    const now = () => (tz ? toZonedTime(new Date(), tz) : new Date());
    const min = config.minDate ? toDate(config.minDate as any, tz) : null;
    const max = config.maxDate ? toDate(config.maxDate as any, tz) : null;
    const hasPresets = Boolean(config.presets && config.presets.length > 0);

    // --- State ---

    let start: Date | null = null;
    let end: Date | null = null;
    // What was reported last: where Cancel goes back to
    let committed: { start: Date | null; end: Date | null } = { start: null, end: null };
    // Between the first press and the second
    let choosing = false;
    let hovered: Date | null = null;
    // -1 is "Custom"
    let activePreset = -1;
    let left = month(now());
    let right = month(left, 1);
    let focus = now();

    const read = (value: DateRange | undefined) => {
        start = value?.start ? toDate(value.start, tz) : null;
        end = value?.end ? toDate(value.end, tz) : null;
        committed = { start, end };
        if (start) look(start);
    };
    /** Two months from this day on. */
    const look = (day: Date) => {
        left = month(day);
        right = month(day, 1);
        focus = day;
    };

    const shell = createShell(container, {
        inline: config.inline,
        isDisabled: () => Boolean(config.disabled),
        label: 'Choose a range',
        clearLabel: 'Clear range',
        className: hasPresets ? 'ottadate--range ottadate--presets' : 'ottadate--range',
        onOpen() {
            choosing = false;
            hovered = null;
            activePreset = -1;
            committed = { start, end };
            look(start ?? now());
            render('draw');
        },
        onClose() {
            // What was not applied was never reported, so the field must not show it
            ({ start, end } = committed);
            choosing = false;
            hovered = null;
            update();
        },
        onClear() {
            start = end = hovered = null;
            choosing = false;
            committed = { start, end };
            update();
            emit();
        },
    });

    // --- The band between the days ---

    /** The range as it stands: chosen, or from the first day to the one under the pointer. */
    function currentRange(): { from: Date; to: Date; done: boolean } | null {
        const other = choosing ? hovered : end;
        if (!start) return null;
        const to = other ?? start;
        return isBefore(to, start) ? { from: to, to: start, done: !choosing } : { from: start, to, done: !choosing };
    }

    /**
     * Lays the band over the months: one piece for each week it crosses, from the edge of its first day to the edge of
     * its last. `draw` runs it in from the start, week after week, so the pieces read as one.
     */
    function drawLine(how: 'follow' | 'draw') {
        const range = currentRange();
        const pieces: { element: HTMLElement; days: number }[] = [];
        for (const grid of shell.popover.querySelectorAll<HTMLElement>('.ottadate-days[data-month]')) {
            const cells = [...grid.querySelectorAll<HTMLElement>('.ottadate-day')];
            cells.forEach((cell) => {
                if (cell.classList.contains('ottadate-day--outside')) return;
                const day = new Date(Number(cell.dataset.time));
                const isStart = Boolean(range && isSameDay(day, range.from));
                const isEnd = Boolean(range && isSameDay(day, range.to) && (range.done || choosing));
                const inside = Boolean(range && !isStart && !isEnd && day > range.from && day < range.to);
                cell.classList.toggle('ottadate-day--range-start', isStart);
                cell.classList.toggle('ottadate-day--range-end', isEnd);
                cell.classList.toggle('ottadate-day--range-middle', inside);
                cell.classList.toggle(
                    'ottadate-day--range-loose',
                    Boolean(choosing && hovered && isSameDay(day, hovered) && !isSameDay(day, start!)),
                );
                cell.setAttribute('aria-pressed', String(isStart || isEnd || inside));
            });
            for (let week = 0; week < 6; week++) {
                let line = grid.querySelector<HTMLElement>(`.ottadate-line[data-week="${week}"]`);
                if (!line) {
                    line = span('ottadate-line', '');
                    line.dataset.week = String(week);
                    line.style.setProperty('--od-week', String(week));
                    line.appendChild(span('ottadate-line-ink', ''));
                    grid.appendChild(line);
                }
                const row = cells.slice(week * 7, week * 7 + 7);
                const inked = row.flatMap((cell, column) =>
                    /ottadate-day--range-/.test(cell.className) ? [{ cell, column }] : [],
                );
                const first = inked[0];
                const last = inked[inked.length - 1];
                const one =
                    inked.length === 1 &&
                    /range-start/.test(first.cell.className) &&
                    /range-end/.test(first.cell.className);
                line.classList.toggle('ottadate-line--on', inked.length > 0 && !one);
                line.classList.toggle('ottadate-line--done', Boolean(range?.done));
                if (!inked.length || one) continue;
                const from = first.column;
                const to = last.column + 1;
                line.style.setProperty('--od-from', String(from / 7));
                line.style.setProperty('--od-to', String(to / 7));
                pieces.push({ element: line.firstElementChild as HTMLElement, days: to - from });
            }
        }
        if (how !== 'draw' || !range?.done || !pieces.length || !canMove(shell.popover)) return;
        const total = pieces.reduce((sum, piece) => sum + piece.days, 0);
        const duration = Math.min(560, 200 + total * 14);
        let before = 0;
        for (const { element, days } of pieces) {
            element.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], {
                duration: (days / total) * duration,
                delay: (before / total) * duration,
                easing: 'linear',
                fill: 'backwards',
            });
            before += days;
        }
    }

    // --- Parts of the panel ---

    const turnLeft = (by: number) => {
        const joined = monthsBetween(left, right) === 1;
        left = month(left, by);
        if (joined || right <= left) right = month(left, 1);
        render('follow');
    };
    const turnRight = (by: number) => {
        const joined = monthsBetween(left, right) === 1;
        right = month(right, by);
        if (joined || right <= left) left = month(right, -1);
        render('follow');
    };

    function calendar(view: Date, slot: 'left' | 'right'): HTMLElement {
        const locale = getIntlLocale(config.locale);
        const title = span('ottadate-header-title', `${getMonthNames(locale)[view.getMonth()]} ${view.getFullYear()}`);
        const turn = slot === 'left' ? turnLeft : turnRight;
        const back = navButton('previous', 'Previous month', () => turn(-1));
        const on = navButton('next', 'Next month', () => turn(1));
        back.dataset.key = `${slot}-back`;
        on.dataset.key = `${slot}-on`;
        const grid = monthGrid({
            locale,
            weekStart: config.firstDayOfWeek ?? 1,
            today: now(),
            min,
            max,
            disabled: config.disabled,
            month: view,
            slot,
            focus,
            hideOutside: true,
            onPick: pickDay,
            onReach(day) {
                focus = day;
                // Into the other month when it is already on screen, else turn to it
                if (slot === 'left' && monthsBetween(right, day) !== 0) turnLeft(Math.sign(monthsBetween(left, day)));
                else if (slot === 'right' && monthsBetween(left, day) !== 0) {
                    turnRight(Math.sign(monthsBetween(right, day)));
                }
                focusDay(shell.popover, day);
                follow(day);
            },
        });
        const follow = (day: Date) => {
            if (!choosing || (hovered && isSameDay(hovered, day))) return;
            hovered = day;
            drawLine('follow');
            count.textContent = describe();
        };
        const dayOf = (target: EventTarget | null) => {
            const cell = (target as HTMLElement).closest?.<HTMLElement>('.ottadate-day:not(.ottadate-day--outside)');
            return cell?.dataset.time ? new Date(Number(cell.dataset.time)) : null;
        };
        grid.addEventListener('mouseover', (e) => {
            const day = dayOf(e.target);
            if (day) follow(day);
        });
        grid.addEventListener('focusin', (e) => {
            const day = dayOf(e.target);
            if (day) follow(day);
        });
        grid.addEventListener('dblclick', (e) => {
            const day = dayOf(e.target);
            if (!day || config.disabled) return;
            // A double click is that one day, applied
            activePreset = -1;
            start = end = day;
            choosing = false;
            committed = { start, end };
            update();
            emit();
            shell.close();
        });
        const header = div('ottadate-header', title, div('ottadate-header-nav', back, on));
        return div(`ottadate-calendar ottadate-calendar--${slot}`, header, grid);
    }

    function presets(): HTMLElement {
        const list = div('ottadate-range-presets');
        list.setAttribute('role', 'group');
        list.setAttribute('aria-label', 'Ranges');
        const item = (label: string, index: number, pick: () => void) => {
            const button = btn('ottadate-range-preset', label, () => {
                if (config.disabled) return;
                activePreset = index;
                choosing = false;
                hovered = null;
                pick();
                render('draw');
            });
            button.classList.toggle('ottadate-range-preset--active', activePreset === index);
            button.setAttribute('aria-pressed', String(activePreset === index));
            button.dataset.key = `preset-${index}`;
            list.appendChild(button);
        };
        item('Custom', -1, () => (start = end = null));
        config.presets!.forEach((preset, index) =>
            item(preset.label, index, () => {
                ({ start, end } = preset.range());
                left = month(start);
                right = month(end);
                if (right <= left) right = month(left, 1);
                focus = start;
            }),
        );
        return list;
    }

    /** The range in words, with how long it is; it counts along while you choose. */
    function describe(): string {
        const range = currentRange();
        if (!range) return 'Pick the first day';
        if (choosing && !hovered) return 'Now the last day';
        const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
        const days = Math.round((day(range.to) - day(range.from)) / 86_400_000) + 1;
        return days === 1 ? '1 day' : `${days} days`;
    }
    const count = span('ottadate-range-count', '');
    count.setAttribute('aria-live', 'polite');

    function footer(): HTMLElement {
        count.textContent = describe();
        if (!hasPresets) {
            const today = btn('ottadate-footer-btn ottadate-footer-btn--primary', 'Today', () => {
                if (config.disabled) return;
                look(now());
                start = now();
                end = hovered = null;
                choosing = true;
                update();
            });
            const clear = btn('ottadate-footer-btn', 'Clear', () => {
                if (config.disabled) return;
                start = end = hovered = null;
                choosing = false;
                committed = { start, end };
                update();
                emit();
            });
            today.disabled = isOut(now(), { min, max });
            today.dataset.key = 'today';
            clear.dataset.key = 'clear';
            return div('ottadate-footer', div('ottadate-footer-group', today, clear), count);
        }
        const cancel = btn('ottadate-range-cancel-btn', 'Cancel', () => {
            ({ start, end } = committed);
            choosing = false;
            hovered = null;
            activePreset = -1;
            // Inline there is nothing to close, so it paints itself
            update();
            shell.close();
        });
        const apply = btn('ottadate-range-apply-btn', 'Apply', () => {
            committed = { start, end };
            update();
            emit();
            shell.close();
        });
        apply.disabled = !start || !end;
        apply.classList.toggle('ottadate-range-apply-btn--disabled', apply.disabled);
        cancel.dataset.key = 'cancel';
        apply.dataset.key = 'apply';
        return div('ottadate-footer ottadate-range-footer', count, div('ottadate-footer-group', cancel, apply));
    }

    // --- Painting and picking ---

    function render(how: 'follow' | 'draw') {
        const settle = rememberMonths(shell.popover);
        const calendars = div('ottadate-range-calendars', calendar(left, 'left'), calendar(right, 'right'));
        calendars.classList.toggle('ottadate-range-calendars--joined', monthsBetween(left, right) === 1);
        if (hasPresets) {
            const body = div('ottadate-range-body', calendars, footer());
            shell.paint(div('ottadate-range-panel', presets(), body));
        } else {
            shell.paint(calendars, footer());
        }
        drawLine(how);
        settle();
    }

    function update() {
        const text = (date: Date) => formatDisplay(date, config.displayFormat!, config.locale);
        shell.show(start && (end ? `${text(start)} – ${text(end)}` : `${text(start)} – …`), config.placeholder!);
        if (shell.isOpen()) render('follow');
    }

    function pickDay(day: Date) {
        activePreset = -1;
        focus = day;
        if (!choosing) {
            start = day;
            end = hovered = null;
            choosing = true;
            update();
            return;
        }
        if (isSameDay(day, start!) && !config.allowSameDay) return;
        [start, end] = isBefore(day, start!) ? [day, start] : [start, day];
        choosing = false;
        hovered = null;
        update();
        // With presets the choice waits for Apply
        if (hasPresets) return;
        committed = { start, end };
        emit();
        shell.close();
    }

    function emit() {
        config.onChange?.({
            start: fromDate(start, config.timestampFormat!, tz),
            end: fromDate(end, config.timestampFormat!, tz),
        });
    }

    read(config.value);
    update();

    return {
        open: shell.open,
        close: shell.close,
        toggle: shell.toggle,
        setValue(value: DateRange) {
            read(value);
            choosing = false;
            hovered = null;
            update();
        },
        getValue: () => ({
            start: fromDate(start, config.timestampFormat!, tz),
            end: fromDate(end, config.timestampFormat!, tz),
        }),
        setOptions(next) {
            config = resolveConfig({ ...config, ...next });
            if (next.value) read(next.value);
            update();
        },
        destroy: shell.destroy,
        isOpen: shell.isOpen,
        element: shell.root,
    };
}
