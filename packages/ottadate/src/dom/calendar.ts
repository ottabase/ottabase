/**
 * @ottabase/ottadate — the calendar: a month of days that slides the way you go, and the month and year choosers behind
 * its title. The date picker, the date and time picker and the range picker all draw it from here.
 */

import {
    buildCalendarGrid,
    getMonthNames,
    getMonthNamesShort,
    getWeekdayLabels,
    getYearRange,
    isSameDay,
} from '../core/utils';
import { btn, canMove, div, iconChevronDown, iconChevronLeft, iconChevronRight, span } from './helpers';

export interface CalendarLook {
    /** For Intl: month and weekday names. */
    locale: string;
    weekStart: 0 | 1;
    today: Date;
    min: Date | null;
    max: Date | null;
    disabled?: boolean;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** By the day, not the hour: a `minDate` of now leaves today open. */
export function isOut(day: Date, look: Pick<CalendarLook, 'min' | 'max'>): boolean {
    if (look.min && day < startOfDay(look.min)) return true;
    return Boolean(look.max && startOfDay(day) > look.max);
}

/** The day itself, or the nearest one that may be picked. */
export function nearestDay(day: Date, look: Pick<CalendarLook, 'min' | 'max'>): Date {
    if (!isOut(day, look)) return day;
    return look.min && day < look.min ? look.min : look.max!;
}

export function navButton(direction: 'previous' | 'next', label: string, onClick: () => void): HTMLButtonElement {
    const button = btn(`ottadate-nav-btn ottadate-nav-btn--${direction}`, '', onClick);
    button.innerHTML = direction === 'previous' ? iconChevronLeft() : iconChevronRight();
    button.setAttribute('aria-label', label);
    button.title = label;
    button.dataset.key = `nav-${label}`;
    return button;
}

export interface MonthGridOptions extends CalendarLook {
    /** Any moment in the month to draw. */
    month: Date;
    /** Which calendar of the panel this is, so a slide finds the same one after a repaint. */
    slot?: string;
    selected?: Date | null;
    /** The day that takes the keyboard. */
    focus: Date;
    /** Leave the days of the neighbouring months out: two months side by side already show them. */
    hideOutside?: boolean;
    onPick: (day: Date) => void;
    /** The keyboard went to a day this month does not have. */
    onReach: (day: Date) => void;
}

/** Weekday names over six weeks of days. */
export function monthGrid(options: MonthGridOptions): HTMLElement {
    const { month } = options;
    const look: CalendarLook = options;
    const inMonth = (day: Date) => day.getMonth() === month.getMonth() && day.getFullYear() === month.getFullYear();

    const weekdays = div('ottadate-weekdays');
    weekdays.setAttribute('aria-hidden', 'true');
    for (const label of getWeekdayLabels(look.weekStart, look.locale)) {
        weekdays.appendChild(span('ottadate-weekday', label));
    }

    const grid = div('ottadate-days');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', `${getMonthNames(look.locale)[month.getMonth()]} ${month.getFullYear()}`);
    grid.dataset.slot = options.slot ?? 'month';
    grid.dataset.month = String(month.getFullYear() * 12 + month.getMonth());

    const longDate = new Intl.DateTimeFormat(look.locale, { dateStyle: 'full' });
    const days = buildCalendarGrid(month.getFullYear(), month.getMonth(), look.weekStart);
    const open = days.filter((day) => inMonth(day) && !isOut(day, look));
    const tabStop = open.find((day) => isSameDay(day, options.focus)) ?? open[0];

    for (const day of days) {
        const button = btn('ottadate-day', String(day.getDate()), () => {
            if (!look.disabled) options.onPick(day);
        });
        const outside = !inMonth(day);
        button.dataset.time = String(day.getTime());
        if (!outside) button.dataset.key = `day-${dayKey(day)}`;
        button.setAttribute('aria-label', longDate.format(day));
        button.tabIndex = !outside && tabStop && isSameDay(day, tabStop) ? 0 : -1;
        if (button.tabIndex === 0) button.dataset.autofocus = '';

        if (outside) {
            button.classList.add('ottadate-day--outside');
            if (options.hideOutside) {
                button.classList.add('ottadate-day--hidden');
                button.disabled = true;
            }
        }
        if (isSameDay(day, look.today)) {
            button.classList.add('ottadate-day--today');
            button.setAttribute('aria-current', 'date');
        }
        if (options.selected !== undefined) {
            const picked = Boolean(options.selected && isSameDay(day, options.selected));
            button.classList.toggle('ottadate-day--selected', picked);
            button.setAttribute('aria-pressed', String(picked));
        }
        if (isOut(day, look)) {
            button.classList.add('ottadate-day--disabled');
            button.disabled = true;
        }
        grid.appendChild(button);
    }

    // Arrows walk the days, Home and End the week, Page Up and Page Down the months (with Shift, the years)
    grid.addEventListener('keydown', (e) => {
        const from = Number((e.target as HTMLElement).dataset.time);
        if (!from) return;
        const day = new Date(from);
        const weekday = (day.getDay() - look.weekStart + 7) % 7;
        const step = (days: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
        const leap = (months: number) => {
            // The 31st stays at the end of a shorter month instead of spilling into the next
            const last = new Date(day.getFullYear(), day.getMonth() + months + 1, 0).getDate();
            return new Date(day.getFullYear(), day.getMonth() + months, Math.min(day.getDate(), last));
        };
        const paged = e.key.startsWith('Page');
        const reached: Date | undefined = {
            ArrowLeft: step(-1),
            ArrowRight: step(1),
            ArrowUp: step(-7),
            ArrowDown: step(7),
            Home: step(-weekday),
            End: step(6 - weekday),
            PageUp: leap(e.shiftKey ? -12 : -1),
            PageDown: leap(e.shiftKey ? 12 : 1),
        }[e.key];
        if (!reached) return;
        e.preventDefault();
        // A page further than the limit ends on the last day there is
        const to = paged ? nearestDay(reached, look) : reached;
        if (isOut(to, look) || isSameDay(to, day)) return;
        const target = inMonth(to) && grid.querySelector<HTMLElement>(`[data-key="day-${dayKey(to)}"]`);
        if (target) {
            grid.querySelectorAll<HTMLElement>('[tabindex="0"]').forEach((other) => (other.tabIndex = -1));
            target.tabIndex = 0;
            target.focus({ preventScroll: true });
        } else {
            options.onReach(to);
        }
    });

    const view = div('ottadate-days-view', grid);
    return div('ottadate-month', weekdays, view);
}

/** Focuses the day the keyboard just reached, after the month that holds it was painted. */
export function focusDay(within: HTMLElement, day: Date): void {
    within.querySelector<HTMLElement>(`[data-key="day-${dayKey(day)}"]`)?.focus({ preventScroll: true });
}

/**
 * Call before a repaint, and the function it returns after: a month that changed slides in from the side you went to while
 * the old one leaves on the other, and a day picked in the same month is reached by its mark, not redrawn.
 */
export function rememberMonths(popover: HTMLElement): () => void {
    if (!canMove(popover)) return () => {};
    const before = new Map(
        [...popover.querySelectorAll<HTMLElement>('.ottadate-days[data-month]')].map((grid) => {
            const mark = grid.querySelector<HTMLElement>('.ottadate-day--selected:not(.ottadate-day--outside)');
            return [
                grid.dataset.slot,
                {
                    month: Number(grid.dataset.month),
                    ghost: grid.cloneNode(true) as HTMLElement,
                    mark: mark && { x: mark.offsetLeft, y: mark.offsetTop },
                },
            ] as const;
        }),
    );
    return () => {
        for (const grid of popover.querySelectorAll<HTMLElement>('.ottadate-days[data-month]')) {
            const was = before.get(grid.dataset.slot);
            if (!was) continue;
            const by = Math.sign(Number(grid.dataset.month) - was.month);
            const timing = { duration: 340, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };
            if (by !== 0) {
                const ghost = was.ghost;
                ghost.removeAttribute('data-month');
                ghost.setAttribute('aria-hidden', 'true');
                ghost.setAttribute('inert', '');
                ghost.classList.add('ottadate-days--leaving');
                grid.parentElement!.appendChild(ghost);
                const leave = ghost.animate([{ transform: 'none' }, { transform: `translateX(${by * -100}%)` }], {
                    ...timing,
                    fill: 'forwards',
                });
                leave.onfinish = leave.oncancel = () => ghost.remove();
                grid.animate([{ transform: `translateX(${by * 100}%)` }, { transform: 'none' }], timing);
                continue;
            }
            const mark = grid.querySelector<HTMLElement>('.ottadate-day--selected:not(.ottadate-day--outside)');
            if (!mark || !was.mark) continue;
            const dx = was.mark.x - mark.offsetLeft;
            const dy = was.mark.y - mark.offsetTop;
            if (!dx && !dy) continue;
            const slide = { ...timing, duration: 260 };
            mark.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
                ...slide,
                pseudoElement: '::before',
            });
            // The number turns when the mark arrives under it
            mark.animate([{ color: getComputedStyle(grid).color }, {}], { ...slide, easing: 'steps(1, jump-end)' });
        }
    };
}

type Mode = 'days' | 'months' | 'years';

export interface CalendarOptions {
    look: () => CalendarLook;
    selected: () => Date | null;
    onPick: (day: Date) => void;
    /** Paint the panel again; the calendar's content has changed. */
    repaint: () => void;
    /** The panel, to move the focus in. */
    within: () => HTMLElement;
}

/** One month with its title, for the pickers that hold one date. */
export function createCalendar(options: CalendarOptions) {
    let view = new Date(options.look().today);
    let mode: Mode = 'days';
    let focus = view;

    const turn = (to: Date) => {
        view = to;
        options.repaint();
    };
    /** The cell that was pressed is gone after the repaint: the keyboard goes to where the calendar expects it. */
    const land = () =>
        options.within().querySelector<HTMLElement>('[data-autofocus]:not(:disabled)')?.focus({ preventScroll: true });
    const by = (years: number, months = 0) => turn(new Date(view.getFullYear() + years, view.getMonth() + months, 1));

    function header(): HTMLElement {
        const { locale } = options.look();
        const [title, back, on] = {
            days: [`${getMonthNames(locale)[view.getMonth()]} ${view.getFullYear()}`, 'Previous month', 'Next month'],
            months: [String(view.getFullYear()), 'Previous year', 'Next year'],
            years: [`${view.getFullYear() - 10} – ${view.getFullYear() + 10}`, 'Earlier years', 'Later years'],
        }[mode];
        const go = (sign: 1 | -1) => (mode === 'days' ? by(0, sign) : by(mode === 'months' ? sign : sign * 20));

        const button = btn('ottadate-header-title', '', () => {
            mode = mode === 'days' ? 'months' : mode === 'months' ? 'years' : 'days';
            options.repaint();
        });
        const caret = span('ottadate-header-caret', '');
        caret.innerHTML = iconChevronDown();
        button.append(span('', title), caret);
        button.dataset.key = 'title';
        button.title = mode === 'days' ? 'Choose a month' : mode === 'months' ? 'Choose a year' : 'Back to the days';
        button.setAttribute('aria-expanded', String(mode !== 'days'));
        return div(
            'ottadate-header',
            button,
            div(
                'ottadate-header-nav',
                navButton('previous', back, () => go(-1)),
                navButton('next', on, () => go(1)),
            ),
        );
    }

    function chooser(kind: 'month' | 'year'): HTMLElement {
        const { locale, today } = options.look();
        const selected = options.selected();
        const cells =
            kind === 'month'
                ? getMonthNamesShort(locale).map((name, index) => ({
                      name,
                      here: index === view.getMonth(),
                      current: view.getFullYear() === today.getFullYear() && index === today.getMonth(),
                      picked: view.getFullYear() === selected?.getFullYear() && index === selected.getMonth(),
                      pick: () => {
                          mode = 'days';
                          turn(new Date(view.getFullYear(), index, 1));
                          land();
                      },
                  }))
                : getYearRange(view.getFullYear(), 10).map((year) => ({
                      name: String(year),
                      here: year === view.getFullYear(),
                      current: year === today.getFullYear(),
                      picked: year === selected?.getFullYear(),
                      pick: () => {
                          mode = 'months';
                          turn(new Date(year, view.getMonth(), 1));
                          land();
                      },
                  }));
        const grid = div(`ottadate-${kind}s`);
        for (const cell of cells) {
            const button = btn(`ottadate-${kind}-cell`, cell.name, cell.pick);
            button.classList.toggle(`ottadate-${kind}-cell--current`, cell.current);
            button.classList.toggle(`ottadate-${kind}-cell--selected`, cell.picked);
            button.setAttribute('aria-pressed', String(cell.picked));
            // One stop for Tab, then the arrow keys, as with the days
            button.tabIndex = cell.here ? 0 : -1;
            if (cell.here) button.dataset.autofocus = '';
            grid.appendChild(button);
        }
        grid.addEventListener('keydown', (e) => {
            const all = [...grid.children] as HTMLElement[];
            const at = all.indexOf(e.target as HTMLElement);
            const row = all.filter((cell) => cell.offsetTop === all[0].offsetTop).length;
            const to = {
                ArrowLeft: at - 1,
                ArrowRight: at + 1,
                ArrowUp: at - row,
                ArrowDown: at + row,
                Home: 0,
                End: all.length - 1,
            }[e.key];
            if (at < 0 || to === undefined) return;
            e.preventDefault();
            if (!all[to]) return;
            all.forEach((cell, index) => (cell.tabIndex = index === to ? 0 : -1));
            all[to].focus({ preventScroll: true });
        });
        return grid;
    }

    return {
        /** Turn to the month of a day, and give that day the keyboard. */
        show(day: Date) {
            view = new Date(day);
            focus = view;
            mode = 'days';
        },
        mode: () => mode,
        render(): HTMLElement[] {
            const body =
                mode === 'days'
                    ? monthGrid({
                          ...options.look(),
                          month: view,
                          selected: options.selected(),
                          focus,
                          onPick(day) {
                              focus = day;
                              options.onPick(day);
                          },
                          onReach(day) {
                              focus = day;
                              turn(new Date(day));
                              focusDay(options.within(), day);
                          },
                      })
                    : chooser(mode === 'months' ? 'month' : 'year');
            return [header(), body];
        },
    };
}
