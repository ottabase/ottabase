/**
 * The year and month of an archive address. An unreadable year is null; a month that was given but is not 1 to 12 is
 * `invalidMonth`, so /blog/archive/2026/13 says so instead of quietly showing the whole year.
 */
export function parseArchiveParams(params: { year?: string; month?: string }) {
    const yearRaw = Number(params.year);
    const year = Number.isInteger(yearRaw) && yearRaw >= 1970 && yearRaw <= 2100 ? yearRaw : null;
    const monthRaw = params.month === undefined ? null : Number(params.month);
    const month = monthRaw !== null && Number.isInteger(monthRaw) && monthRaw >= 1 && monthRaw <= 12 ? monthRaw : null;
    return { year, month, invalidMonth: params.month !== undefined && month === null };
}
