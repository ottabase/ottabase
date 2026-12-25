/** Small counts and lists, said the way a person says them: what every page of the admin writes its sentences with. */

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** A number that starts a sentence: "Three", and digits from ten on. */
export const numeral = (n: number) => NUMBERS[n] ?? n.toLocaleString();

/** "1 table", "2 tables", "70,102 runs". */
export const some = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** "One table", "Two tables": the same at the start of a sentence. */
export const someStart = (n: number, one: string, many = `${one}s`) => `${numeral(n)} ${n === 1 ? one : many}`;

/** "a", "a and b", "a, b and c". */
export const listed = (parts: string[]) =>
    parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
