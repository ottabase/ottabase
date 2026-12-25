import { useEffect } from 'react';

/*
 * Hover, focus and press are born from a pointer, so a page can only ever show one of them at a time. This holds one of
 * them for every control on the page at once, the way a browser's inspector does: it reads the rules the page already
 * has and adds a copy that also answers to `[data-hold]`. Nothing here knows what a hovered button looks like.
 */
export type Hold = 'rest' | 'hover' | 'focus' | 'press';

const CONTROLS = 'a[href], button, input, select, textarea, [tabindex="0"], [role="menuitem"]';
/** `(?<!\\)`: in `.hover\:underline:hover` only the second one is the state, the first is a name. */
const PSEUDO: Record<Exclude<Hold, 'rest'>, RegExp> = {
    hover: /(?<!\\):hover\b/g,
    focus: /(?<!\\):focus(-visible|-within)?\b/g,
    press: /(?<!\\):(active|hover)\b/g,
};
const ON: Record<Exclude<Hold, 'rest'>, string> = {
    hover: "[data-hold='hover'] [data-stage] *",
    focus: `[data-hold='focus'] [data-stage] :is(${CONTROLS})`,
    press: `[data-hold='press'] [data-stage] :is(${CONTROLS})`,
};

/** The rules that speak of a state, rewritten to answer to the hold, with the layers and conditions around them. */
export function heldRules(rules: Iterable<CSSRule>, hold: Exclude<Hold, 'rest'>): string {
    const pseudo = PSEUDO[hold];
    const held = `:is(${ON[hold]})`;
    let css = '';
    for (const rule of rules) {
        if (rule instanceof CSSStyleRule) {
            if (rule.cssText.search(pseudo) === -1) continue;
            // A held hover is wanted on a touch screen too
            css += rule.cssText.replace(/@media \(hover: hover\)/g, '@media all').replace(pseudo, held);
        } else if ('cssRules' in rule && !(rule instanceof CSSKeyframesRule)) {
            const inner = heldRules((rule as CSSGroupingRule).cssRules, hold);
            if (!inner) continue;
            const head = rule.cssText.slice(0, rule.cssText.indexOf('{')).trim();
            css += /^@media \(hover: hover\)$/.test(head) ? inner : `${head}{${inner}}`;
        }
    }
    return css;
}

/** Puts the held rules on the page while a state is held, and takes them away again. */
export function useHold(hold: Hold) {
    useEffect(() => {
        if (hold === 'rest') return;
        let css = '';
        for (const sheet of document.styleSheets) {
            try {
                css += heldRules(sheet.cssRules, hold);
            } catch {
                // A sheet from another site does not show its rules, and holds none of the kit's
            }
        }
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);
        return () => style.remove();
    }, [hold]);
}
