import { pathPatternToRegex } from '@ottabase/ottalayout';

export interface RouteRule {
    pathPattern: string;
    layoutTemplateId: string;
    brandKitId?: string;
    priority?: number;
    tokenOverridesJson?: string | null;
}

/**
 * What a rule does with an address: it decides, it matches but a higher one decided first, it matches with the same
 * number as another (nobody promises which of them wins), or it does not match.
 */
export type RuleState = 'wins' | 'tied' | 'outranked' | 'silent';

const priorityOf = (rule: RouteRule) => rule.priority ?? 0;

export function matches(pattern: string, address: string): boolean {
    try {
        return pattern !== '' && pathPatternToRegex(pattern).test(address);
    } catch {
        return false;
    }
}

/** Highest number first, as the app tries them. The most specific address leads among equals, to read well. */
export const inOrder = <R extends RouteRule>(rules: R[]): R[] =>
    [...rules].sort(
        (a, b) =>
            priorityOf(b) - priorityOf(a) ||
            Number(a.pathPattern.includes('*')) - Number(b.pathPattern.includes('*')) ||
            a.pathPattern.localeCompare(b.pathPattern),
    );

export function judge<R extends RouteRule>(address: string, rules: R[]): { states: Map<R, RuleState>; winners: R[] } {
    const matching = inOrder(rules).filter((rule) => matches(rule.pathPattern, address));
    const top = matching.length ? priorityOf(matching[0]) : 0;
    const winners = matching.filter((rule) => priorityOf(rule) === top);
    const states = new Map<R, RuleState>(
        rules.map((rule) => [
            rule,
            winners.includes(rule)
                ? winners.length > 1
                    ? 'tied'
                    : 'wins'
                : matching.includes(rule)
                  ? 'outranked'
                  : 'silent',
        ]),
    );
    return { states, winners };
}

/** Why an address gets what it gets, in a sentence or two. */
export function explain(address: string, rules: RouteRule[]): string {
    const { winners } = judge(address, rules);
    if (winners.length === 0) return 'No rule matches, so it gets the home page frame and the default kit.';
    const [first, second] = winners;
    if (second) {
        return `${first.pathPattern} and ${second.pathPattern} both match with priority ${priorityOf(first)}, so either may win. Give one a higher number.`;
    }
    const next = inOrder(rules).find((rule) => rule !== first && matches(rule.pathPattern, address));
    return next
        ? `${first.pathPattern} wins with priority ${priorityOf(first)}. ${next.pathPattern} matches too, but it is at ${priorityOf(next)}.`
        : `${first.pathPattern} is the only rule that matches.`;
}

/** Whatever was typed or pasted, as the path the app would see: no host, no query, always a leading slash. */
export function toPath(typed: string): string {
    const bare = typed
        .trim()
        .replace(/^[a-z][\w+.-]*:\/\/[^/?#]*/i, '')
        .replace(/[?#].*$/, '');
    return bare.startsWith('/') ? bare : `/${bare}`;
}

/** Which pages a pattern covers, in words. */
export function sayCover(pattern: string): string {
    const value = pattern.trim();
    if (!value) return 'An address, like /blog or /blog/**.';
    if (!value.startsWith('/')) return 'Start with a slash, or it matches no page.';
    if (value === '/**') return 'Every page.';
    if (value === '/*') return 'Pages one step from the top, like /blog, but not /blog/a-post.';
    if (!value.includes('*')) return 'This one page.';
    const base = value.replace(/\/\*{1,2}$/, '');
    if (value.endsWith('/**') && !base.includes('*')) return `${base} and everything under it.`;
    if (value.endsWith('/*') && !base.includes('*')) return `Pages directly under ${base}, not deeper.`;
    return 'One star is one step of the address, two stars are any number of them.';
}

/** An address a pattern matches, to try it with: `/docs/**` gives `/docs/example`. */
export const exampleOf = (pattern: string) => toPath(pattern.replace(/\*\*?/g, 'example'));

/** The rules in what GET /api/brand sends: spelled out, or folded into one kit and short rows when there is only one. */
export function rulesOf(config: {
    routeMappings?: RouteRule[];
    kit?: string;
    routes?: Array<[string, string, number]>;
}): RouteRule[] {
    if (config.routeMappings?.length) return config.routeMappings;
    return (config.routes ?? []).map(([pathPattern, layoutTemplateId, priority]) => ({
        pathPattern,
        layoutTemplateId,
        priority,
        brandKitId: config.kit,
    }));
}
