/** How alike two vectors point, 0 to 1: the number a search by meaning sorts by. */
export function likeness(a: number[], b: number[]): number {
    let dot = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const x = a[i] ?? 0;
        const y = b[i] ?? 0;
        dot += x * y;
        aa += x * x;
        bb += y * y;
    }
    return aa && bb ? Math.max(0, dot / Math.sqrt(aa * bb)) : 0;
}

const TOY = 96;
/**
 * A stand-in for a real vector, made in the browser from the letters of the text: three at a time, hashed into 96
 * numbers. Two texts are alike when they share letters. It knows nothing of what they mean.
 */
export function toyVector(text: string): number[] {
    const vector = new Array<number>(TOY).fill(0);
    const letters = ` ${text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()} `;
    for (let i = 0; i + 3 <= letters.length; i++) {
        let hash = 2166136261;
        for (let k = i; k < i + 3; k++) hash = Math.imul(hash ^ letters.charCodeAt(k), 16777619);
        const slot = (hash >>> 0) % TOY;
        vector[slot] = (vector[slot] ?? 0) + ((hash >>> 16) & 1 ? 1 : -1);
    }
    return vector;
}

/** A vector of any length as a line of `points` heights from -1 to 1, each the mean of the numbers under it. */
export function outline(vector: number[], points = 96): number[] {
    const size = Math.max(1, vector.length / points);
    const means = Array.from({ length: Math.min(points, vector.length) }, (_, i) => {
        const part = vector.slice(Math.floor(i * size), Math.max(Math.floor(i * size) + 1, Math.floor((i + 1) * size)));
        return part.reduce((sum, value) => sum + value, 0) / part.length;
    });
    const most = Math.max(...means.map(Math.abs), 1e-9);
    return means.map((value) => value / most);
}
