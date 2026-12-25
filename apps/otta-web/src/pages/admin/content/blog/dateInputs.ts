/**
 * A stored moment to and from `<input type="datetime-local">`. The control speaks the person's own clock, so both ways
 * go through local time: a post set for 9:00 shows 9:00 when it is opened again, and saving it again does not move it.
 */
export function toLocalInput(value: number | string | null | undefined): string {
    if (value === null || value === undefined || value === '') return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const two = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function fromLocalInput(value: string): number | null {
    if (!value) return null;
    const time = new Date(value).getTime();
    return Number.isFinite(time) && time > 0 ? time : null;
}
