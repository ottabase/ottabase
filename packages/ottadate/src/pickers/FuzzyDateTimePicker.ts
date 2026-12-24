/**
 * @ottabase/ottadate — FuzzyDateTimePicker
 *
 * Picker for dates the user only partially remembers. Every section asks the
 * same recursive question — "when in X?" — answerable at three fidelities:
 * name the sub-unit (drill deeper), pick a PART chip (a coarse terminal
 * answer like "early" / "summer" / "night"), or stop. The resolution is
 * DERIVED from how deep the user went (see core/fuzzy-selection.ts).
 *
 * Layout (decade mode shown; default mode starts at the year stepper):
 *   [ early 90s, summer 98, 21 jul 2010 ]   ← type it; the sentence below follows as you type
 *   Early 1990s                  Roughly    ← the live sentence
 *   Jan 1, 1990 to Dec 31, 1993             ← what it covers
 *   ━━━━━━━━━━──────────────────            ← the same, on its decade or its year
 *   ‹  1990s  ›
 *   When in the 1990s?
 *   [Early][Mid][Late]                      ← decade parts (terminal)
 *   [1990][1991]…[1999]                     ← or name the year (drills deeper)
 *   When in 1996?
 *   [Early][Mid][Late][Spring][Summer][Autumn][Winter]
 *   [Jan][Feb]…[Dec]
 *   When in May? … When on May 21? …        ← same pattern all the way down
 *   [Today] [Clear]              [Done]     ← every change auto-applies
 *
 * Usage:
 *   const picker = OttaDate.createFuzzyDateTimePicker(container, {
 *       onChange: (fuzzy) => console.log(fuzzy),
 *   });
 */

import { PART_LABELS } from '../core/fuzzy';
import { describeFuzzyWindow, placeFuzzyDate } from '../core/fuzzy-window';
import { parseFuzzyInput, parseWeekday } from '../core/parse';
import type { FuzzyDateTime, FuzzyDateTimePickerInstance, FuzzyDateTimePickerOptions } from '../core/types';
import { getIntlLocale, getMonthNames, getMonthNamesShort } from '../core/utils';
import { navButton } from '../dom/calendar';
import { createFuzzyPicker, fuzzyTimeFields, isTooCoarse, type FuzzyPicker } from '../dom/fuzzy';
import { btn, canMove, div, el, span } from '../dom/helpers';

export function createFuzzyDateTimePicker(
    container: HTMLElement,
    options: FuzzyDateTimePickerOptions = {},
): FuzzyDateTimePickerInstance {
    // --- The answer so far: the sentence, what it covers, and where that is ---

    const sentence = div('ottadate-fuzzy-headline');
    const covers = div('ottadate-fuzzy-covers');
    covers.setAttribute('aria-live', 'polite');
    const soft = span('ottadate-fuzzy-line-soft', '');
    const ink = span('ottadate-fuzzy-line-ink', '');
    const track = div('ottadate-fuzzy-line-track', soft, ink);
    const ends = div('ottadate-fuzzy-line-ends', span('', ''), span('', ''));
    const line = div('ottadate-fuzzy-line', track, ends);
    line.setAttribute('aria-hidden', 'true');
    let drawn = { from: 0, to: 0 };

    /** Shows a value: the picked one, or the one being typed. */
    function showAnswer(picker: FuzzyPicker, value: FuzzyDateTime | null) {
        const { locale, hemisphere } = picker.config();
        sentence.textContent = value ? value.label : 'Pick what you remember';
        sentence.classList.toggle('ottadate-fuzzy-headline--empty', !value);
        covers.textContent = value
            ? describeFuzzyWindow(value, getIntlLocale(locale))
            : 'A year is enough. Stop wherever you are unsure.';
        covers.classList.remove('ottadate-fuzzy-covers--wrong');

        const place = value && placeFuzzyDate(value, { hemisphere });
        const { state, base, decadeStart } = picker.sel();
        const decade = place ? place.unit === 'decade' : base === 'decade' && !state.yearSet;
        const start = place ? place.start : decade ? decadeStart() : state.year;
        track.style.setProperty('--od-ticks', decade ? '10' : '12');
        const names = getMonthNamesShort(getIntlLocale(locale));
        ends.children[0].textContent = decade ? String(start) : `${names[0]} ${start}`;
        ends.children[1].textContent = decade ? String(start + 9) : names[11];

        // A day of a year is a hair: keep it wide enough to see
        const width = (a: number, b: number) => ({ left: `${a * 100}%`, width: `max(4px, ${(b - a) * 100}%)` });
        Object.assign(ink.style, place ? width(place.from, place.to) : { left: '0', width: '0' });
        Object.assign(soft.style, place ? width(place.softFrom, place.softTo) : { left: '0', width: '0' });
        const next = place ? { from: place.from, to: place.to } : { from: 0, to: 0 };
        if ((next.from !== drawn.from || next.to !== drawn.to) && canMove(ink)) {
            ink.animate([width(drawn.from, drawn.to), width(next.from, next.to)], {
                duration: 320,
                easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            });
        }
        drawn = next;
    }

    /**
     * Type-to-parse field: "summer 98" or "next friday" goes straight into the selection, and the sentence says what it
     * was taken for before it is. Strict: what cannot be read is said so, never guessed at.
     */
    function quickEntry(picker: FuzzyPicker): HTMLElement {
        const { hemisphere, formatLabel, disabled } = picker.config();
        const examples =
            picker.sel().base === 'decade'
                ? 'early 90s, summer 98, 21 jul 2010'
                : 'summer 98, last friday, 21 jul 2010';
        const entry = el('input', {
            className: 'ottadate-fuzzy-entry',
            type: 'text',
            placeholder: examples,
            autocomplete: 'off',
            spellcheck: 'false',
            'aria-label': 'Type a date',
        }) as HTMLInputElement;
        entry.dataset.key = 'entry';
        entry.dataset.autofocus = '';
        entry.disabled = Boolean(disabled);

        const read = () => parseFuzzyInput(entry.value, { hemisphere, formatLabel });
        const wrong = (message: string) => {
            entry.classList.add('ottadate-fuzzy-entry--invalid');
            entry.setAttribute('aria-invalid', 'true');
            covers.textContent = message;
            covers.classList.add('ottadate-fuzzy-covers--wrong');
        };
        const take = () => {
            const typed = entry.value.trim();
            if (!typed) return;
            const value = read();
            if (value && !isTooCoarse(value, picker.sel())) {
                entry.value = '';
                picker.change((sel) => sel.load(value));
            } else if (value) {
                wrong('That is a whole decade. This date needs a year, like 1994.');
            } else if (parseWeekday(typed.toLowerCase()) != null) {
                wrong(`Which ${typed.toLowerCase()}? Try “last ${typed.toLowerCase()}”.`);
            } else {
                wrong('That did not read as a date. Try “summer 98” or “last friday”.');
            }
        };

        entry.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            take();
        });
        entry.addEventListener('change', take);
        entry.addEventListener('input', () => {
            entry.classList.remove('ottadate-fuzzy-entry--invalid');
            entry.removeAttribute('aria-invalid');
            const value = read();
            showAnswer(picker, value && !isTooCoarse(value, picker.sel()) ? value : picker.sel().build());
        });
        return entry;
    }

    function answer(picker: FuzzyPicker): HTMLElement {
        showAnswer(picker, picker.sel().build());
        const row = div('ottadate-fuzzy-headline-row', sentence);
        if (picker.config().allowApproximate !== false) {
            const on = picker.sel().state.approximate;
            const toggle = btn('ottadate-fuzzy-approx-toggle', 'Roughly', () =>
                picker.change((sel) => sel.toggleApproximate()),
            );
            toggle.title = 'Could be a little before or after';
            toggle.classList.toggle('ottadate-fuzzy-approx-toggle--active', on);
            toggle.setAttribute('aria-pressed', String(on));
            toggle.dataset.key = 'roughly';
            row.appendChild(toggle);
        }
        return div('ottadate-fuzzy-answer', row, covers, line);
    }

    // --- The questions, one level at a time ---

    /** "When in 1996?" with the chips that answer it coarsely, over the control that answers it exactly. */
    function question(picker: FuzzyPicker, text: string, named: boolean, exact: HTMLElement): HTMLElement {
        const section = div('ottadate-fuzzy-section', span('ottadate-fuzzy-label', text));
        const parts = named ? [] : picker.sel().partOptions();
        if (parts.length) {
            const row = div('ottadate-fuzzy-parts');
            for (const part of parts) {
                // Early, mid and late on one row, the seasons on the next
                if (part === 'spring') row.appendChild(span('ottadate-fuzzy-break', ''));
                const on = picker.sel().state.part === part;
                const chip = btn('ottadate-part-chip', PART_LABELS[part], () =>
                    picker.change((sel) => sel.togglePart(part)),
                );
                chip.classList.toggle('ottadate-part-chip--active', on);
                chip.setAttribute('aria-pressed', String(on));
                chip.dataset.key = `part-${part}`;
                row.appendChild(chip);
            }
            section.appendChild(row);
        }
        section.appendChild(exact);
        return section;
    }

    /** A grid of answers; pressing the chosen one again takes it back. */
    function choices(
        className: string,
        cell: string,
        key: string,
        items: { text: string; on: boolean; pick: () => void }[],
    ): HTMLElement {
        const grid = div(className);
        items.forEach(({ text, on, pick }, index) => {
            const button = btn(cell, text, pick);
            button.classList.toggle(`${cell}--selected`, on);
            button.setAttribute('aria-pressed', String(on));
            if (on) button.title = 'Press again to clear';
            button.dataset.key = `${key}-${index}`;
            grid.appendChild(button);
        });
        return grid;
    }

    function decadeStepper(picker: FuzzyPicker): HTMLElement {
        return div(
            'ottadate-fuzzy-year-stepper',
            navButton('previous', 'Previous decade', () => picker.change((sel) => sel.stepDecade(-1))),
            span('ottadate-fuzzy-stepper-value', `${picker.sel().decadeStart()}s`),
            navButton('next', 'Next decade', () => picker.change((sel) => sel.stepDecade(1))),
        );
    }

    /** The year can be typed: 1994 is four keys, not thirty presses. */
    function yearStepper(picker: FuzzyPicker): HTMLElement {
        const { state } = picker.sel();
        const input = el('input', {
            className: 'ottadate-fuzzy-year-input',
            type: 'text',
            inputmode: 'numeric',
            maxlength: '4',
            autocomplete: 'off',
            'aria-label': 'Year',
        }) as HTMLInputElement;
        input.value = String(state.year);
        input.dataset.key = 'year';
        input.disabled = Boolean(picker.config().disabled);
        const take = () => {
            if (/^[1-9]\d{3}$/.test(input.value)) picker.change((sel) => sel.setYear(Number(input.value)));
        };
        input.addEventListener('focus', () => input.select());
        // Taken with its fourth digit, so nothing is left to happen when the next control is pressed
        input.addEventListener('input', () => Number(input.value) !== state.year && take());
        input.addEventListener('blur', () => (input.value = String(state.year)));
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') take();
            else if (e.key === 'ArrowUp') picker.change((sel) => sel.stepYear(1));
            else if (e.key === 'ArrowDown') picker.change((sel) => sel.stepYear(-1));
            else return;
            e.preventDefault();
        });
        return div(
            'ottadate-fuzzy-year-stepper',
            navButton('previous', 'Previous year', () => picker.change((sel) => sel.stepYear(-1))),
            input,
            navButton('next', 'Next year', () => picker.change((sel) => sel.stepYear(1))),
        );
    }

    function questions(picker: FuzzyPicker): HTMLElement[] {
        const sel = picker.sel();
        const { state } = sel;
        const locale = getIntlLocale(picker.config().locale);
        const month = getMonthNames(locale)[state.month];
        const list: HTMLElement[] = [sel.base === 'decade' ? decadeStepper(picker) : yearStepper(picker)];

        if (sel.base === 'decade' && sel.levelAllowed('year')) {
            const start = sel.decadeStart();
            const years = Array.from({ length: 10 }, (_, i) => start + i).map((year) => ({
                text: String(year),
                on: state.yearSet && year === state.year,
                pick: () => picker.change((s) => s.toggleYear(year)),
            }));
            const grid = choices('ottadate-months ottadate-months--years', 'ottadate-month-cell', 'year', years);
            list.push(question(picker, `When in the ${start}s?`, state.yearSet, grid));
        }
        if (sel.levelAllowed('month') && state.yearSet) {
            const months = getMonthNamesShort(locale).map((text, index) => ({
                text,
                on: state.monthSet && index === state.month,
                pick: () => picker.change((s) => s.toggleMonth(index)),
            }));
            const grid = choices('ottadate-months', 'ottadate-month-cell', 'month', months);
            list.push(question(picker, `When in ${state.year}?`, state.monthSet, grid));
        }
        if (sel.levelAllowed('day') && state.monthSet) {
            const days = Array.from({ length: sel.daysInMonth() }, (_, i) => i + 1).map((day) => ({
                text: String(day),
                on: state.daySet && day === state.day,
                pick: () => picker.change((s) => s.toggleDay(day)),
            }));
            const grid = choices('ottadate-days ottadate-days--fuzzy', 'ottadate-day', 'day', days);
            list.push(question(picker, `When in ${month}?`, state.daySet, grid));
        }
        if (sel.levelAllowed('hour') && state.daySet) {
            const section = question(
                picker,
                `When on ${month} ${state.day}?`,
                false,
                div(
                    'ottadate-fuzzy-time',
                    // An hour is a finer answer than "evening": the chips step back while there is one
                    ...fuzzyTimeFields(picker, () =>
                        section.classList.toggle('ottadate-fuzzy-section--timed', state.hour != null),
                    ),
                    span('ottadate-fuzzy-hint', 'Leave blank if you are not sure'),
                ),
            );
            section.classList.toggle('ottadate-fuzzy-section--timed', state.hour != null);
            list.push(section);
        }
        return list;
    }

    function footer(picker: FuzzyPicker): HTMLElement {
        const today = btn('ottadate-footer-btn', 'Today', () => picker.change((sel) => sel.setToday()));
        const clear = btn('ottadate-footer-btn', 'Clear', () => picker.change((sel) => sel.clear()));
        today.dataset.key = 'today';
        clear.dataset.key = 'clear';
        const group = div('ottadate-footer-group', today, clear);
        if (picker.config().inline) return div('ottadate-footer', group);
        const done = btn('ottadate-footer-btn ottadate-footer-btn--done', 'Done', () => picker.shell().close());
        done.dataset.key = 'done';
        return div('ottadate-footer', group, done);
    }

    return createFuzzyPicker(container, options, {
        className: 'ottadate--fuzzy',
        content: (picker) => [
            div(
                'ottadate-fuzzy',
                picker.config().quickEntry !== false ? quickEntry(picker) : null,
                answer(picker),
                ...questions(picker),
            ),
            footer(picker),
        ],
        refresh: (picker) => showAnswer(picker, picker.sel().build()),
    });
}
