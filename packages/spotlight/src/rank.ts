import type { SpotlightResult } from './types';

/** How well one entry answers the query: lower is better, null is no match. */
function score(result: SpotlightResult, query: string): number | null {
    const label = result.label.toLowerCase();
    if (label === query) return 0;
    if (label.startsWith(query)) return 1;
    if (label.split(/[\s/·-]+/).some((word) => word.startsWith(query))) return 2;
    if (label.includes(query)) return 3;
    if (result.keywords?.some((keyword) => keyword.toLowerCase().startsWith(query))) return 4;
    if (result.keywords?.some((keyword) => keyword.toLowerCase().includes(query))) return 5;
    if (result.description?.toLowerCase().includes(query)) return 6;
    return null;
}

/**
 * Filter and order entries for a query. Every word must match somewhere; the best matches come first, and entries
 * of one group stay together under it (the group holding the best match leads). An empty query returns the entries
 * marked `suggested`, or all of them when none is marked.
 */
export function rankSpotlightResults(results: SpotlightResult[], query: string, max = 50): SpotlightResult[] {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
        const suggested = results.filter((result) => result.suggested);
        return (suggested.length > 0 ? suggested : results).slice(0, max);
    }

    const whole = words.join(' ');
    const matches: { result: SpotlightResult; score: number }[] = [];
    for (const result of results) {
        const exact = score(result, whole);
        const parts = words.map((word) => score(result, word));
        if (exact === null && parts.some((part) => part === null)) continue;
        matches.push({ result, score: exact ?? 3 + Math.max(...(parts as number[])) });
    }

    const best = new Map<string, number>();
    for (const match of matches) {
        const group = match.result.group ?? '';
        best.set(group, Math.min(best.get(group) ?? Infinity, match.score));
    }
    const groups = [...best.keys()];
    return matches
        .sort((a, b) => {
            const [groupA, groupB] = [a.result.group ?? '', b.result.group ?? ''];
            if (groupA !== groupB) {
                return best.get(groupA)! - best.get(groupB)! || groups.indexOf(groupA) - groups.indexOf(groupB);
            }
            return a.score - b.score;
        })
        .slice(0, max)
        .map((match) => match.result);
}
