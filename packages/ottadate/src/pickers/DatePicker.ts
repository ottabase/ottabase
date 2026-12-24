/**
 * @ottabase/ottadate — DatePicker
 *
 * Framework-agnostic single date picker. Mounts to a DOM container.
 * Getter/setter works with UTC unix timestamps by default.
 *
 * Usage:
 *   const picker = OttaDate.createDatePicker(container, {
 *       value: 1704067200,
 *       onChange: (ts) => console.log(ts),
 *   });
 */

import { toZonedTime } from 'date-fns-tz';
import type { DatePickerInstance, DatePickerOptions } from '../core/types';
import { formatDisplay, fromDate, getIntlLocale, resolveConfig, resolveTimezone, toDate } from '../core/utils';
import { createCalendar, isOut, rememberMonths } from '../dom/calendar';
import { btn, div } from '../dom/helpers';
import { createShell } from '../dom/shell';

export function createDatePicker(container: HTMLElement, options: DatePickerOptions = {}): DatePickerInstance {
    let config = resolveConfig(options);
    const tz = resolveTimezone(config.timezone!);
    const now = () => (tz ? toZonedTime(new Date(), tz) : new Date());
    const min = config.minDate ? toDate(config.minDate as any, tz) : null;
    const max = config.maxDate ? toDate(config.maxDate as any, tz) : null;
    let selected = toDate(config.value, tz);

    const shell = createShell(container, {
        inline: config.inline,
        isDisabled: () => Boolean(config.disabled),
        label: 'Choose a date',
        clearLabel: 'Clear date',
        onOpen() {
            calendar.show(selected ?? now());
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
        onPick(day) {
            pick(day);
            shell.close();
        },
        repaint: render,
        within: () => shell.popover,
    });

    function footer(): HTMLElement {
        const today = btn('ottadate-footer-btn ottadate-footer-btn--primary', 'Today', () => {
            if (config.disabled) return;
            calendar.show(now());
            pick(now());
            shell.close();
        });
        const clear = btn('ottadate-footer-btn', 'Clear', () => {
            if (!config.disabled) pick(null);
        });
        today.disabled = isOut(now(), { min, max });
        today.dataset.key = 'today';
        clear.dataset.key = 'clear';
        return div('ottadate-footer', today, clear);
    }

    function render() {
        const settle = rememberMonths(shell.popover);
        shell.paint(...calendar.render(), footer());
        settle();
    }

    function update() {
        shell.show(selected && formatDisplay(selected, config.displayFormat!, config.locale), config.placeholder!);
        if (shell.isOpen()) render();
    }

    function pick(day: Date | null) {
        selected = day;
        update();
        config.onChange?.(fromDate(selected, config.timestampFormat!, tz));
    }

    function set(value: DatePickerOptions['value']) {
        selected = toDate(value, tz);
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
