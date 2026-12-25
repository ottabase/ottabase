import { Calendar, CalendarDayButton } from '@ottabase/ui';
import { useState, type ComponentProps } from 'react';

const JANUARY = new Date(2027, 0);
/** Jobs already booked, by day of the month. */
const BOOKED: Record<number, number> = { 6: 2, 11: 1, 12: 3, 19: 1, 20: 3 };

/** A day with a mark under it for each job on the press. */
function PressDay(props: ComponentProps<typeof CalendarDayButton>) {
    const jobs = props.modifiers.outside ? 0 : (BOOKED[props.day.date.getDate()] ?? 0);
    return (
        <CalendarDayButton {...props}>
            {props.children}
            <span
                className="absolute inset-x-0 bottom-1 flex justify-center gap-0.5"
                aria-label={jobs ? `${jobs} booked` : undefined}
            >
                {Array.from({ length: jobs }, (_, index) => (
                    <span key={index} className="size-1 rounded-full bg-current opacity-60" />
                ))}
            </span>
        </CalendarDayButton>
    );
}

export default function CalendarExample() {
    const [day, setDay] = useState<Date | undefined>(new Date(2027, 0, 8));
    const [run, setRun] = useState<{ from: Date | undefined; to?: Date }>({
        from: new Date(2027, 0, 18),
        to: new Date(2027, 0, 22),
    });
    return (
        <div className="flex flex-wrap items-start justify-center gap-6">
            <Calendar
                mode="single"
                weekStartsOn={1}
                defaultMonth={JANUARY}
                selected={day}
                onSelect={setDay}
                disabled={{ dayOfWeek: [0, 6] }}
                components={{ DayButton: PressDay }}
                className="rounded-xl border bg-card shadow-xs"
            />
            <Calendar
                mode="range"
                weekStartsOn={1}
                defaultMonth={JANUARY}
                selected={run}
                onSelect={(range) => setRun(range ?? { from: undefined })}
                captionLayout="dropdown"
                startMonth={JANUARY}
                endMonth={new Date(2028, 11)}
                fixedWeeks
                className="rounded-xl border bg-card shadow-xs"
            />
        </div>
    );
}
