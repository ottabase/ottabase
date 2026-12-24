/**
 * @ottabase/ottadate — FuzzyDateTimeCompact
 *
 * The fuzzy date as a sentence of native selects, for forms and side panels:
 *
 *   [ Sometime ▾ ] [ 2020 ▾ ] [ Any month ▾ ]           → "Sometime in 2020"
 *   [ Summer ▾ ]   [ 1998 ▾ ] [ Any month ▾ ]           → "Summer 1998"
 *   [ Late ▾ ] [ 2010 ▾ ] [ May ▾ ] [ Any day ▾ ]       → "Late May 2010"
 *   [ Sometime ▾ ] [ 1990s ▾ ] [ Any year ▾ ]           → "Sometime in the 1990s"
 *
 * "Any month" and "Any day" keep the answer coarse; naming one refines it. Every change applies at once.
 *
 * Usage:
 *   const picker = OttaDate.createFuzzyDateTimeCompact(container, {
 *       onChange: (fuzzy) => console.log(fuzzy),
 *       inline: true,
 *   });
 */

import { PART_LABELS } from '../core/fuzzy';
import { describeFuzzyWindow } from '../core/fuzzy-window';
import type { DatePart, FuzzyDateTimePickerInstance, FuzzyDateTimePickerOptions } from '../core/types';
import { getIntlLocale, getMonthNames } from '../core/utils';
import { createFuzzyPicker, fuzzyTimeFields, type FuzzyPicker } from '../dom/fuzzy';
import { btn, div, el, iconChevronDown, span } from '../dom/helpers';

/** Year dropdown span: memories lean on the past, so it is long backwards. */
const YEARS_AHEAD = 10;
const YEARS_BACK = 100;
const DECADES_BACK = 12;

type Choice = { value: string; label: string };
const numbers = (from: number, to: number): Choice[] =>
    Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => String(from + (to < from ? -i : i))).map((value) => ({
        value,
        label: value,
    }));

export function createFuzzyDateTimeCompact(
    container: HTMLElement,
    options: FuzzyDateTimePickerOptions = {},
): FuzzyDateTimePickerInstance {
    const sentence = span('ottadate-compact-desc', '');
    const covers = span('ottadate-compact-covers', '');

    function showAnswer(picker: FuzzyPicker) {
        const value = picker.sel().build();
        sentence.textContent = value ? value.label : 'Pick what you remember';
        sentence.classList.toggle('ottadate-compact-desc--empty', !value);
        covers.textContent = value ? describeFuzzyWindow(value, getIntlLocale(picker.config().locale)) : '';
    }

    /** One word of the sentence: a native select, so a phone shows its own picker. */
    function word(
        picker: FuzzyPicker,
        name: string,
        choices: Choice[],
        value: string,
        take: (value: string) => void,
    ): HTMLElement {
        const select = el('select', {
            className: 'ottadate-compact-select',
            'aria-label': name,
        }) as HTMLSelectElement;
        select.dataset.key = name;
        select.disabled = Boolean(picker.config().disabled);
        for (const choice of choices) {
            const option = el('option', { value: choice.value }, choice.label) as HTMLOptionElement;
            option.selected = choice.value === value;
            select.appendChild(option);
        }
        select.classList.toggle('ottadate-compact-select--any', value === '');
        select.addEventListener('change', () => take(select.value));
        const chevron = span('ottadate-compact-select-chevron', '');
        chevron.innerHTML = iconChevronDown();
        return div(`ottadate-compact-select-wrapper ottadate-compact-${name.toLowerCase()}`, select, chevron);
    }

    /** [part] [decade?] [year] [month?] [day?] [Roughly] */
    function words(picker: FuzzyPicker): HTMLElement {
        const sel = picker.sel();
        const { state, base } = sel;
        const { change } = picker;
        const row = div('ottadate-compact-row');
        const optional = (label: string, required: boolean) => (required ? [] : [{ value: '', label }]);

        const parts = sel.partOptions();
        if (parts.length) {
            const choices = [
                { value: '', label: 'Sometime' },
                ...parts.map((p) => ({ value: p, label: PART_LABELS[p] })),
            ];
            const part = word(picker, 'Part', choices, state.part ?? '', (value) =>
                change((s) => s.setPart(value === '' ? null : (value as DatePart))),
            );
            row.appendChild(part);
        }

        const thisYear = new Date().getFullYear();
        if (base === 'decade') {
            const now = thisYear - (thisYear % 10);
            const shown = sel.decadeStart();
            const decades: Choice[] = [];
            for (let d = Math.max(now + 10, shown); d >= Math.min(now - DECADES_BACK * 10, shown); d -= 10) {
                decades.push({ value: String(d), label: `${d}s` });
            }
            row.appendChild(
                word(picker, 'Decade', decades, String(shown), (value) =>
                    change((s) => s.stepDecade((Number(value) - shown) / 10)),
                ),
            );
        }

        if (sel.levelAllowed('year')) {
            const start = sel.decadeStart();
            const years =
                base === 'decade'
                    ? [{ value: '', label: 'Any year' }, ...numbers(start + 9, start)]
                    : numbers(
                          Math.max(thisYear + YEARS_AHEAD, state.year),
                          Math.min(thisYear - YEARS_BACK, state.year),
                      );
            row.appendChild(
                word(picker, 'Year', years, state.yearSet ? String(state.year) : '', (value) =>
                    // Naming the year that is set takes it back, which is what "Any year" means
                    change((s) => (value === '' ? s.toggleYear(state.year) : s.setYear(Number(value)))),
                ),
            );
        }

        if (sel.levelAllowed('month') && state.yearSet) {
            const months = getMonthNames(getIntlLocale(picker.config().locale)).map((label, index) => ({
                value: String(index),
                label,
            }));
            const choices = [...optional('Any month', base !== 'decade' && base !== 'year'), ...months];
            row.appendChild(
                word(picker, 'Month', choices, state.monthSet ? String(state.month) : '', (value) =>
                    change((s) => (value === '' ? s.clearMonth() : s.setMonth(Number(value)))),
                ),
            );
        }

        if (sel.levelAllowed('day') && state.monthSet) {
            const required = !['decade', 'year', 'month'].includes(base);
            const choices = [...optional('Any day', required), ...numbers(1, sel.daysInMonth())];
            row.appendChild(
                word(picker, 'Day', choices, state.daySet ? String(state.day) : '', (value) =>
                    change((s) => (value === '' ? s.clearDay() : s.setDay(Number(value)))),
                ),
            );
        }

        if (picker.config().allowApproximate !== false) {
            const chip = btn('ottadate-part-chip ottadate-compact-approx-chip', 'Roughly', () =>
                change((s) => s.toggleApproximate()),
            );
            chip.title = 'Could be a little before or after';
            chip.classList.toggle('ottadate-part-chip--active', state.approximate);
            chip.setAttribute('aria-pressed', String(state.approximate));
            chip.dataset.key = 'roughly';
            row.appendChild(chip);
        }
        return row;
    }

    function footer(picker: FuzzyPicker): HTMLElement {
        const now = btn('ottadate-footer-btn', 'Now', () => picker.change((sel) => sel.setNow()));
        const clear = btn('ottadate-footer-btn', 'Clear', () => picker.change((sel) => sel.clear()));
        now.dataset.key = 'now';
        clear.dataset.key = 'clear';
        return div('ottadate-footer', div('ottadate-footer-group', now, clear));
    }

    return createFuzzyPicker(container, options, {
        className: 'ottadate--compact',
        content(picker) {
            showAnswer(picker);
            const sel = picker.sel();
            const timed = sel.levelAllowed('hour') && sel.state.daySet;
            return [
                div(
                    'ottadate-compact-wrapper',
                    div('ottadate-compact-answer', sentence, covers),
                    words(picker),
                    timed ? div('ottadate-compact-row ottadate-compact-time', ...fuzzyTimeFields(picker)) : null,
                ),
                footer(picker),
            ];
        },
        refresh: showAnswer,
    });
}
