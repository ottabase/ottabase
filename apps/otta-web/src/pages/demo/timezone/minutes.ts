/** Arithmetic for the clocks and the planner: whole minutes, wall time in a zone, and what a drag of a hand means. */
import { getTimezoneOffsetMinutes, type Timezone } from '@ottabase/utils/timezone';

export const MINUTE = 60_000;
export const DAY = 24 * 60;

/** Minutes since midnight on the wall in this zone, seconds as a fraction. */
export function wallMinutes(at: number, zone: Timezone): number {
    const local = at / MINUTE + getTimezoneOffsetMinutes(zone, new Date(at));
    return ((local % DAY) + DAY) % DAY;
}

/** Days between the calendar date here and there: -1, 0 or 1. */
export function dayApart(at: number, there: Timezone, here: Timezone): number {
    const date = (zone: Timezone) => Math.floor((at / MINUTE + getTimezoneOffsetMinutes(zone, new Date(at))) / DAY);
    return date(there) - date(here);
}

/** Clockwise degrees from twelve for a point around the centre. */
export function angleOf(x: number, y: number): number {
    return (Math.atan2(x, -y) * (180 / Math.PI) + 360) % 360;
}

/**
 * How many minutes a hand moves to point at this angle, the short way round: past twelve it carries on into the next
 * hour instead of jumping back. The minute hand goes round in 60 minutes, the hour hand in 720.
 */
export function minutesTo(angle: number, minutes: number, round: 60 | 720): number {
    const target = (angle / 360) * round;
    const by = (((target - (minutes % round)) % round) + round * 1.5) % round;
    return Math.round(by - round / 2);
}

/** "10 h 30 min" */
export function span(minutes: number): string {
    const whole = Math.abs(minutes);
    const hours = Math.floor(whole / 60);
    const rest = whole % 60;
    return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}
