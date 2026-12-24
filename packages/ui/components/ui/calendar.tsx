'use client';

import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import * as React from 'react';
import { DayPicker, getDefaultClassNames, type DayButton, type PropsRange } from 'react-day-picker';

import { cn } from '@ottabase/ui/lib/utils';
import { Button, buttonVariants } from './button';

/*
 * A range is one band: the two days at its ends are marks, and the band runs from the middle of the one to the middle of
 * the other, rounded where a week ends. It belongs to the cells; the buttons lie on it. While only the first day is
 * chosen, a lighter band follows the pointer to show what the next press would take.
 */
const BAND = 'first:rounded-l-md last:rounded-r-md';
const HALF = 'before:absolute before:inset-y-0 before:-z-10';
const TO_NEXT = 'before:start-1/2 before:end-0 last:before:hidden';
const TO_PREVIOUS = 'before:start-0 before:end-1/2 first:before:hidden';

// Made once: a part made again at each render is a new part, and the day under the pointer would be replaced mid-press
const PARTS: React.ComponentProps<typeof DayPicker>['components'] = {
    Root: ({ className, rootRef, ...props }) => (
        <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />
    ),
    Chevron: ({ className, orientation, ...props }) => {
        const Icon =
            orientation === 'left' ? ChevronLeftIcon : orientation === 'right' ? ChevronRightIcon : ChevronDownIcon;
        return <Icon data-slot="calendar-chevron" className={cn('size-4', className)} {...props} />;
    },
    DayButton: CalendarDayButton,
    WeekNumber: ({ children, ...props }) => (
        <td data-slot="calendar-week-number" {...props}>
            <div className="flex size-[var(--cell-size)] items-center justify-center text-center">{children}</div>
        </td>
    ),
};

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function Calendar({
    className,
    classNames,
    showOutsideDays = true,
    captionLayout = 'label',
    buttonVariant = 'ghost',
    formatters,
    components,
    modifiers,
    modifiersClassNames,
    onDayMouseEnter,
    onDayMouseLeave,
    ...props
}: React.ComponentProps<typeof DayPicker> & {
    buttonVariant?: React.ComponentProps<typeof Button>['variant'];
}) {
    const defaultClassNames = getDefaultClassNames();

    const [over, setOver] = React.useState<Date | null>(null);
    const range = props.mode === 'range' ? (props as PropsRange).selected : undefined;
    // One day so far: the next press sets the other end
    const from = range?.from && (!range.to || sameDay(range.from, range.to)) ? range.from : null;
    const ahead = from && over && !sameDay(from, over) ? { from, to: over, forward: over > from } : null;

    return (
        <DayPicker
            onDayMouseEnter={(day, state, event) => {
                setOver(state.disabled ? null : day);
                onDayMouseEnter?.(day, state, event);
            }}
            onDayMouseLeave={(day, state, event) => {
                setOver(null);
                onDayMouseLeave?.(day, state, event);
            }}
            modifiers={{
                ...modifiers,
                ...(ahead && {
                    ahead_first: ahead.forward ? ahead.from : ahead.to,
                    ahead_last: ahead.forward ? ahead.to : ahead.from,
                    ahead_middle: ahead.forward
                        ? { after: ahead.from, before: ahead.to }
                        : { after: ahead.to, before: ahead.from },
                }),
            }}
            modifiersClassNames={{
                ahead_first: cn(HALF, TO_NEXT, 'before:bg-accent/55'),
                ahead_last: cn(HALF, TO_PREVIOUS, 'before:bg-accent/55'),
                ahead_middle: cn(BAND, 'bg-accent/55'),
                ...modifiersClassNames,
            }}
            showOutsideDays={showOutsideDays}
            className={cn(
                // A day cell is a 36px square, the Design System's control height
                'bg-background group/calendar p-3 [--cell-size:2.25rem] [[data-slot=card-content]_&]:bg-transparent [[data-slot=popover-content]_&]:bg-transparent',
                String.raw`rtl:[&_.rdp-button\_next>svg]:rotate-180`,
                String.raw`rtl:[&_.rdp-button\_previous>svg]:rotate-180`,
                className,
            )}
            captionLayout={captionLayout}
            formatters={{
                formatMonthDropdown: (date) => date.toLocaleString('default', { month: 'short' }),
                ...formatters,
            }}
            classNames={{
                root: cn('w-fit', defaultClassNames.root),
                months: cn('flex gap-4 flex-col md:flex-row relative', defaultClassNames.months),
                month: cn('flex flex-col w-full gap-4', defaultClassNames.month),
                nav: cn(
                    'flex items-center gap-1 w-full absolute top-0 inset-x-0 justify-between',
                    defaultClassNames.nav,
                ),
                button_previous: cn(
                    buttonVariants({ variant: buttonVariant }),
                    'size-[var(--cell-size)] aria-disabled:opacity-50 p-0 select-none',
                    defaultClassNames.button_previous,
                ),
                button_next: cn(
                    buttonVariants({ variant: buttonVariant }),
                    'size-[var(--cell-size)] aria-disabled:opacity-50 p-0 select-none',
                    defaultClassNames.button_next,
                ),
                month_caption: cn(
                    'flex items-center justify-center h-[var(--cell-size)] w-full px-[var(--cell-size)]',
                    defaultClassNames.month_caption,
                ),
                dropdowns: cn(
                    'w-full flex items-center text-sm font-medium justify-center h-[var(--cell-size)] gap-0.5',
                    defaultClassNames.dropdowns,
                ),
                dropdown_root: cn(
                    // Reads as the month's title until it is touched. Focus edge + halo: the field-focus rule in styles/ui.css
                    'relative rounded-md border border-transparent transition duration-fast ease-theme hover:bg-muted',
                    defaultClassNames.dropdown_root,
                ),
                dropdown: cn('absolute bg-popover inset-0 opacity-0', defaultClassNames.dropdown),
                caption_label: cn(
                    'select-none font-medium',
                    captionLayout === 'label'
                        ? 'text-sm'
                        : 'rounded-md pl-2 pr-1 flex items-center gap-1 text-sm h-8 [&>svg]:text-muted-foreground [&>svg]:size-3.5',
                    defaultClassNames.caption_label,
                ),
                // Rows are flex, not table rows: margins between weeks apply, and each day shares the width
                table: 'w-full border-collapse',
                weekdays: cn('flex', defaultClassNames.weekdays),
                weekday: cn(
                    'text-muted-foreground rounded-md flex-1 font-normal text-[0.8rem] select-none text-center',
                    defaultClassNames.weekday,
                ),
                week: cn('flex w-full mt-2', defaultClassNames.week),
                week_number_header: cn('select-none w-[var(--cell-size)]', defaultClassNames.week_number_header),
                week_number: cn('text-[0.8rem] select-none text-muted-foreground', defaultClassNames.week_number),
                day: cn(
                    'relative isolate w-full h-full p-0 text-center aspect-square group/day select-none',
                    defaultClassNames.day,
                ),
                // A range of one day is only its mark
                range_start: cn(
                    HALF,
                    TO_NEXT,
                    '[&:not(:has([data-range-end=true]))]:before:bg-accent',
                    defaultClassNames.range_start,
                ),
                range_middle: cn(BAND, 'bg-accent', defaultClassNames.range_middle),
                range_end: cn(
                    HALF,
                    TO_PREVIOUS,
                    '[&:not(:has([data-range-start=true]))]:before:bg-accent',
                    defaultClassNames.range_end,
                ),
                today: cn(defaultClassNames.today),
                // The day is a button with its own ink
                outside: cn('[&_button]:text-faint-foreground', defaultClassNames.outside),
                disabled: cn('text-muted-foreground opacity-50', defaultClassNames.disabled),
                hidden: cn('invisible', defaultClassNames.hidden),
                ...classNames,
            }}
            components={{ ...PARTS, ...components }}
            {...props}
        />
    );
}

function CalendarDayButton({ className, day, modifiers, ...props }: React.ComponentProps<typeof DayButton>) {
    const defaultClassNames = getDefaultClassNames();

    const ref = React.useRef<HTMLButtonElement>(null);
    React.useEffect(() => {
        if (modifiers.focused) ref.current?.focus();
    }, [modifiers.focused]);

    const { selected, today, range_middle: middle, ahead_first: first, ahead_last: last } = modifiers;
    const look = middle
        ? // On the band already: it only needs its ink, and today a ring, because its own fill is the band's
          cn('text-accent-foreground hover:bg-primary/15', today && 'font-semibold ring-1 ring-inset ring-primary/45')
        : selected
          ? 'bg-primary font-semibold text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground'
          : first || last
            ? // The end that is not pressed yet
              'bg-accent font-semibold text-accent-foreground ring-2 ring-inset ring-primary hover:bg-accent hover:text-accent-foreground'
            : today && 'bg-accent font-semibold text-accent-foreground';

    return (
        <Button
            ref={ref}
            variant="ghost"
            size="icon"
            data-day={day.date.toLocaleDateString()}
            data-selected-single={
                modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle
            }
            data-range-start={modifiers.range_start}
            data-range-end={modifiers.range_end}
            data-range-middle={modifiers.range_middle}
            className={cn(
                'flex aspect-square size-auto w-full min-w-[var(--cell-size)] flex-col gap-1 font-normal leading-none tabular-nums group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 [&>span]:text-xs [&>span]:opacity-70',
                look,
                defaultClassNames.day,
                className,
            )}
            {...props}
        />
    );
}

export { Calendar, CalendarDayButton };
