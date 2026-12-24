/**
 * @ottabase/ottadate — DateTimePicker
 *
 * Framework-agnostic date + time picker. A calendar, and under it the day as a line: drag along it for the time, or type
 * the hour and the minute. Getter/setter works with UTC unix timestamps by default.
 *
 * Usage:
 *   const picker = OttaDate.createDateTimePicker(container, {
 *       value: 1704067200,
 *       onChange: (ts) => console.log(ts),
 *       showSeconds: false,
 *       use12Hour: false,
 *   });
 */

import { toZonedTime } from 'date-fns-tz';
import type { DateTimePickerInstance, DateTimePickerOptions } from '../core/types';
import {
    formatDisplay,
    formatTime,
    fromDate,
    getIntlLocale,
    pad2,
    resolveConfig,
    resolveTimezone,
    toDate,
} from '../core/utils';
import { createCalendar, isOut, nearestDay, rememberMonths } from '../dom/calendar';
import { btn, div, el, span } from '../dom/helpers';
import { createShell } from '../dom/shell';

const DAY = 24 * 60;
/** The line snaps to this many minutes, or to the picker's own step when that is wider. */
const LINE_STEP = 15;

export function createDateTimePicker(
    container: HTMLElement,
    options: DateTimePickerOptions = {},
): DateTimePickerInstance {
    let config = resolveConfig({
        placeholder: 'Select date and time',
        showSeconds: false,
        use12Hour: false,
        minuteStep: 1,
        ...options,
    });

    const tz = resolveTimezone(config.timezone!);
    const now = () => (tz ? toZonedTime(new Date(), tz) : new Date());
    const min = config.minDate ? toDate(config.minDate as any, tz) : null;
    const max = config.maxDate ? toDate(config.maxDate as any, tz) : null;
    let selected = toDate(config.value, tz);

    // The clock is kept beside the date, so a time can be set first and the next day picked keeps it
    let hours = 0;
    let minutes = 0;
    let seconds = 0;
    const readClock = (date: Date) => {
        hours = date.getHours();
        minutes = date.getMinutes();
        seconds = date.getSeconds();
    };
    readClock(selected ?? now());

    const shell = createShell(container, {
        inline: config.inline,
        isDisabled: () => Boolean(config.disabled),
        label: 'Choose a date and time',
        clearLabel: 'Clear',
        onOpen() {
            calendar.show(selected ?? now());
            if (selected) readClock(selected);
            render();
        },
        onClear: () => pick(null),
    });

    const calendar = createCalendar({
        look: () => ({
            locale: getIntlLocale(config.locale),
            weekStart: config.firstDayOfWeek ?? 1,
            today: now(),
            min,
            max,
            disabled: config.disabled,
        }),
        selected: () => selected,
        onPick: (day) => pick(at(day)),
        repaint: render,
        within: () => shell.popover,
    });

    /** Where a time goes that is set before any day: today, or the nearest day that may be picked. */
    const anyDay = () => selected ?? nearestDay(now(), { min, max });
    /** A day, at the time on the clock. */
    const at = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes, seconds);

    function label(): string | null {
        if (!selected) return null;
        const clock = config.showSeconds ? ':ss' : '';
        const time = formatTime(selected, config.use12Hour ? `hh:mm${clock} a` : `HH:mm${clock}`, config.locale);
        return `${formatDisplay(selected, config.displayFormat!, config.locale)} ${time}`;
    }

    // --- The time ---

    function timeRow(): HTMLElement {
        const inputs: { input: HTMLInputElement; read: () => number }[] = [];
        const line = el('input', {
            className: 'ottadate-timeline-input',
            type: 'range',
            min: '0',
            max: String(DAY - 1),
            step: '1',
            'aria-label': 'Time of day',
        }) as HTMLInputElement;
        line.dataset.key = 'timeline';
        line.disabled = Boolean(config.disabled);

        const period = btn('ottadate-time-period', '', () => {
            if (config.disabled) return;
            hours = (hours + 12) % 24;
            commit();
        });
        period.setAttribute('aria-label', 'AM or PM');

        /** The clock on the fields and on the line, wherever it was changed from. */
        const sync = () => {
            for (const { input, read } of inputs) if (input !== document.activeElement) input.value = pad2(read());
            const minuteOfDay = hours * 60 + minutes;
            line.value = String(minuteOfDay);
            line.style.setProperty('--od-at', String(minuteOfDay / DAY));
            line.setAttribute('aria-valuetext', `${pad2(hours)}:${pad2(minutes)}`);
            period.textContent = hours < 12 ? 'AM' : 'PM';
            shell.show(label(), config.placeholder!);
        };
        const commit = () => {
            selected = at(anyDay());
            sync();
            emit();
        };

        const field = (
            name: string,
            range: () => [number, number],
            step: number,
            read: () => number,
            write: (value: number) => void,
        ) => {
            const [from, to] = range();
            const input = el('input', {
                className: 'ottadate-time-input',
                type: 'number',
                inputmode: 'numeric',
                min: String(from),
                max: String(to),
                step: String(step),
                'aria-label': name,
            }) as HTMLInputElement;
            input.dataset.key = `time-${name}`;
            input.disabled = Boolean(config.disabled);
            const apply = (value: number) => {
                write(Math.max(from, Math.min(to, value)));
                input.value = pad2(read());
                commit();
            };
            input.addEventListener('focus', () => input.select());
            input.addEventListener('change', () => apply(parseInt(input.value, 10) || 0));
            // Up and Down go round: after 55, in fives, comes 00
            input.addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                const next = read() + (e.key === 'ArrowUp' ? step : -step);
                apply(next > to ? from : next < from ? to - ((to - from) % step) : next);
            });
            inputs.push({ input, read });
            return input;
        };

        const hour = field(
            'Hour',
            () => (config.use12Hour ? [1, 12] : [0, 23]),
            1,
            () => (config.use12Hour ? hours % 12 || 12 : hours),
            (value) => (hours = config.use12Hour ? (value % 12) + (hours >= 12 ? 12 : 0) : value),
        );
        const minute = field(
            'Minute',
            () => [0, 59],
            config.minuteStep || 1,
            () => minutes,
            (value) => (minutes = value),
        );
        const clock = div('ottadate-time-scroll', hour, span('ottadate-time-separator', ':'), minute);
        if (config.showSeconds) {
            clock.append(
                span('ottadate-time-separator', ':'),
                field(
                    'Second',
                    () => [0, 59],
                    1,
                    () => seconds,
                    (value) => (seconds = value),
                ),
            );
        }
        if (config.use12Hour) clock.appendChild(period);

        // Moving along the line shows the time at once and reports it when you let go
        const snap = Math.max(LINE_STEP, config.minuteStep || 1);
        line.addEventListener('input', () => {
            const value = Math.min(DAY - 1, Math.round(Number(line.value) / snap) * snap);
            hours = Math.floor(value / 60);
            minutes = value % 60;
            seconds = 0;
            selected = at(anyDay());
            sync();
        });
        line.addEventListener('change', emit);
        line.addEventListener('keydown', (e) => {
            const by = { ArrowRight: snap, ArrowUp: snap, ArrowLeft: -snap, ArrowDown: -snap }[e.key];
            if (!by) return;
            e.preventDefault();
            const value = Math.max(0, Math.min(DAY - 1, Math.round((hours * 60 + minutes + by) / snap) * snap));
            hours = Math.floor(value / 60);
            minutes = value % 60;
            commit();
        });

        const preset = (text: string, h: number, m: number, s: number) => {
            const button = btn('ottadate-timeline-mark', text, () => {
                if (config.disabled) return;
                [hours, minutes, seconds] = [h, m, s];
                commit();
            });
            button.dataset.key = `mark-${text}`;
            return button;
        };
        const marks = config.use12Hour ? ['12 am', 'Noon', '11:59 pm'] : ['00:00', '12:00', '23:59'];

        const face = (text: string, on: boolean) => {
            const button = btn('ottadate-clock-toggle-btn', text, () => {
                if (config.disabled || on === config.use12Hour) return;
                config = resolveConfig({ ...config, use12Hour: on });
                update();
            });
            button.classList.toggle('ottadate-clock-toggle-btn--active', on === Boolean(config.use12Hour));
            button.setAttribute('aria-pressed', String(on === Boolean(config.use12Hour)));
            button.dataset.key = `face-${text}`;
            return button;
        };

        const row = div(
            'ottadate-time-container',
            div('ottadate-time', clock, div('ottadate-clock-toggle', face('12h', true), face('24h', false))),
            div(
                'ottadate-timeline',
                line,
                div(
                    'ottadate-timeline-marks',
                    preset(marks[0], 0, 0, 0),
                    preset(marks[1], 12, 0, 0),
                    preset(marks[2], 23, 59, 59),
                ),
            ),
        );
        sync();
        return row;
    }

    function footer(): HTMLElement {
        const nowButton = btn('ottadate-footer-btn ottadate-footer-btn--primary', 'Now', () => {
            if (config.disabled) return;
            readClock(now());
            calendar.show(now());
            pick(now());
        });
        const clear = btn('ottadate-footer-btn', 'Clear', () => {
            if (!config.disabled) pick(null);
        });
        nowButton.disabled = isOut(now(), { min, max });
        nowButton.dataset.key = 'now';
        clear.dataset.key = 'clear';
        const group = div('ottadate-footer-group', nowButton, clear);
        if (config.inline) return div('ottadate-footer', group);
        const done = btn('ottadate-footer-btn ottadate-footer-btn--done', 'Done', shell.close);
        done.dataset.key = 'done';
        return div('ottadate-footer', group, done);
    }

    // --- Painting and picking ---

    function render() {
        const settle = rememberMonths(shell.popover);
        shell.paint(...calendar.render(), ...(calendar.mode() === 'days' ? [timeRow()] : []), footer());
        settle();
    }

    function update() {
        shell.show(label(), config.placeholder!);
        if (shell.isOpen()) render();
    }

    function emit() {
        config.onChange?.(fromDate(selected, config.timestampFormat!, tz));
    }

    function pick(date: Date | null) {
        selected = date;
        update();
        emit();
    }

    function set(value: DateTimePickerOptions['value']) {
        selected = toDate(value, tz);
        // With nothing picked the clock goes back to now, or the next day picked would take the old time with it
        readClock(selected ?? now());
        if (selected) calendar.show(selected);
    }

    calendar.show(selected ?? now());
    update();

    return {
        open: shell.open,
        close: shell.close,
        toggle: shell.toggle,
        setValue(value) {
            set(value);
            update();
        },
        getValue: () => fromDate(selected, config.timestampFormat!, tz),
        setOptions(next) {
            config = resolveConfig({ ...config, ...next });
            if (next.value !== undefined) set(next.value);
            update();
        },
        destroy: shell.destroy,
        isOpen: shell.isOpen,
        element: shell.root,
    };
}
