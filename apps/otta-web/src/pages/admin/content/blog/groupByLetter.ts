/** A list in the order of an index: by first letter, digits and signs under "#", accents beside their plain letter. */
export function groupByLetter<T>(items: T[], nameOf: (item: T) => string): Array<{ letter: string; items: T[] }> {
    const groups = new Map<string, T[]>();
    const sorted = [...items].sort((a, b) =>
        nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base', numeric: true }),
    );
    for (const item of sorted) {
        const first = [...nameOf(item).trim().normalize('NFD')][0]?.toLocaleUpperCase() ?? '';
        const letter = /\p{L}/u.test(first) ? first : '#';
        const group = groups.get(letter);
        if (group) group.push(item);
        else groups.set(letter, [item]);
    }
    return [...groups].map(([letter, list]) => ({ letter, items: list }));
}
