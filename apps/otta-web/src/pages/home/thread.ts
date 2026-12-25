/** The home page's line: one stroke through any number of places, in the order given. */

export interface Stretch {
    /** The level run the line makes along this place. */
    left: number;
    right: number;
    y: number;
}

const n = (value: number) => Math.round(value * 10) / 10;

/**
 * A single path that runs along every stretch and curves between them. It enters each one at the nearer end, so it
 * turns back like a hand does instead of lifting and starting again, and it always leaves and arrives level.
 */
export function threadPath(stretches: Stretch[]): string {
    let x = 0;
    let y = 0;
    let heading = 1;
    return stretches
        .map((place, index) => {
            const next = index === 0 || Math.abs(place.left - x) <= Math.abs(place.right - x) ? 1 : -1;
            const [enter, leave] = next === 1 ? [place.left, place.right] : [place.right, place.left];
            let reach = `M${n(enter)} ${n(place.y)}`;
            if (index > 0) {
                const across = Math.abs(enter - x);
                const down = Math.abs(place.y - y);
                const pull = Math.max(Math.min(across * 0.45, 120), Math.min(down * 0.7, 48));
                // On one line there is nothing to turn around: a shallow dip carries it under the words between
                const dip = down < 4 ? Math.min(8, across * 0.12) : 0;
                reach = `C${n(x + pull * heading)} ${n(y + dip)} ${n(enter - pull * next)} ${n(place.y + dip)} ${n(enter)} ${n(place.y)}`;
            }
            x = leave;
            y = place.y;
            heading = next;
            return `${reach}H${n(leave)}`;
        })
        .join('');
}

export interface Word extends Stretch {
    /** Whether the line goes to this one. */
    on: boolean;
}

/**
 * A single path to every word it is meant for, through a paragraph of them, that never runs over a word. It keeps to the
 * gaps between the rows: close under a word it is for, a little lower under the ones it only passes. At the end of a row
 * it goes round the outside and comes back along the next one the other way, as a hand would write it.
 *
 * `drop` is how much lower, `margin` how far outside the words it turns.
 */
export function rowsPath(words: Word[], { drop = 5, margin = 10 }: { drop?: number; margin?: number } = {}): string {
    const rows: { y: number; right: number; stops: Word[] }[] = [];
    for (const word of words) {
        let row = rows.at(-1);
        if (!row || Math.abs(row.y - word.y) > 2) rows.push((row = { y: word.y, right: 0, stops: [] }));
        row.right = Math.max(row.right, word.right);
        if (word.on) row.stops.push(word);
    }

    let path = '';
    let x = 0;
    let y = 0;
    let heading = 1;
    let from = -1;
    const slope = drop * 2.4;
    /** Sideways to `to`, on the way to the height `next`. With no room for the slope it stays at the height it is. */
    const along = (next: number, to: number) => {
        const room = (to - x) * heading;
        if (next !== y && room >= slope) {
            const [middle, end] = [x + (slope / 2) * heading, x + slope * heading];
            path += `C${n(middle)} ${n(y)} ${n(middle)} ${n(next)} ${n(end)} ${n(next)}`;
            y = next;
        }
        path += `H${n(to)}`;
        x = to;
    };

    rows.forEach((row, index) => {
        if (row.stops.length === 0) return;
        const lane = row.y + drop;
        if (from >= 0) {
            // Round the outside of every row it passes on the way down, this one too
            const outside =
                heading === 1
                    ? Math.max(...rows.slice(from + 1, index + 1).map(({ right }) => right), x) + margin
                    : -margin;
            const corner = Math.min(margin, (row.y - rows[from].y - drop) / 2);
            along(rows[from].y + drop, outside - corner * heading);
            path += `Q${n(outside)} ${n(y)} ${n(outside)} ${n(y + corner)}`;
            heading = -heading;
            x = outside + corner * heading;
            // A word right at the turn is met at its own height: there is no room to come up to it
            const first = heading === 1 ? row.stops[0].left : row.stops[row.stops.length - 1].right;
            y = (first - x) * heading < slope ? row.y : lane;
            path += `V${n(y - corner)}Q${n(outside)} ${n(y)} ${n(x)} ${n(y)}`;
        }
        for (const stop of heading === 1 ? row.stops : [...row.stops].reverse()) {
            const [enter, leave] = heading === 1 ? [stop.left, stop.right] : [stop.right, stop.left];
            if (!path) path = `M${n(enter)} ${n(row.y)}`;
            else {
                // Down to the lane only where there is room to come up again; next door it goes straight across
                if (y === lane || (enter - x) * heading >= 2 * slope) along(lane, enter - slope * heading);
                along(row.y, enter);
            }
            path += `H${n(leave)}`;
            [x, y] = [leave, row.y];
        }
        from = index;
    });
    return path;
}
