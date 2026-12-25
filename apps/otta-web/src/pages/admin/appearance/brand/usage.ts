import type { LayoutMappingItem } from './brandApi';

/** The addresses a kit paints, the widest first: `/**` before `/demo/**` before `/login`. */
export function usesOf(kitId: string, mappings: LayoutMappingItem[]): string[] {
    const width = (pattern: string) => (pattern === '/**' ? 0 : pattern.includes('*') ? 1 : 2);
    return [...new Set(mappings.filter((rule) => rule.brandKitId === kitId).map((rule) => rule.pathPattern))].sort(
        (a, b) => width(a) - width(b) || a.localeCompare(b),
    );
}

/** An address pattern as a person would say it. */
export const sayPattern = (pattern: string) => pattern.replace(/\/\*\*$/, '') || 'every page';

/** Where a kit is seen, in one sentence. */
export function sayUse(uses: string[]): string {
    if (uses.length === 0) return 'No page uses this kit yet.';
    // The catch-all rule covers whatever no other rule claims
    if (uses[0] === '/**') return 'Paints every page that has no kit of its own.';
    const [first, second, ...rest] = uses.map(sayPattern);
    if (!second) return `Paints ${first}.`;
    return rest.length ? `Paints ${first}, ${second} and ${rest.length} more.` : `Paints ${first} and ${second}.`;
}
