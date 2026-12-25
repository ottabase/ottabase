import { DEMO_ACCOUNT_GATES } from '@/pages/demo/demoAccountGates';
import { demoAt, DEMO_GROUPS, DEMO_ITEMS, DEMOS_IN_ORDER } from '@/pages/demo/demoItems';
import { describe, expect, it } from 'vitest';

const PAGES = import.meta.glob('../router.tsx', { eager: true, query: '?raw', import: 'default' }) as Record<
    string,
    string
>;
/** Every page the router has under /demo, but for the front page. */
const routes = new Set(
    [...Object.values(PAGES)[0].matchAll(/demoChild\(\s*'([^'/][^']*)'/g)].map(([, path]) => `/demo/${path}`),
);

describe('Demo gallery coverage', () => {
    it('leaves no section of the gallery empty', () => {
        for (const group of DEMO_GROUPS) {
            expect(
                DEMO_ITEMS.some((item) => item.group === group.id),
                group.id,
            ).toBe(true);
        }
    });

    it('lists every demo there is a page for, and no other', () => {
        /** Opened from a demo's own page, and not a demo by itself. */
        const inner = ['/demo/cloudflare/pdf/playground'];
        expect(routes.size).toBeGreaterThan(40);
        expect([...DEMO_ITEMS.map((item) => item.to), ...inner].sort()).toEqual([...routes].sort());
    });

    it('tells one row from the next by its name and by its icon', () => {
        const labels = DEMO_ITEMS.map((item) => item.label);
        expect(labels.filter((label, at) => labels.indexOf(label) !== at)).toEqual([]);
        const icons = DEMO_ITEMS.map((item) => item.icon);
        expect(DEMO_ITEMS.filter((item, at) => icons.indexOf(item.icon) !== at).map((item) => item.label)).toEqual([]);
    });

    it('pages through a chapter in the order the rail shows it', () => {
        expect([...DEMOS_IN_ORDER].sort((a, b) => a.to.localeCompare(b.to))).toEqual(
            [...DEMO_ITEMS].sort((a, b) => a.to.localeCompare(b.to)),
        );
        const order = DEMOS_IN_ORDER.map((item) => item.to);
        const chapter = DEMO_ITEMS.filter((item) => item.parent === '/demo/cloudflare').map((item) => item.to);
        expect(chapter).toHaveLength(9);
        // Right after the page they belong to, with nothing between
        const start = order.indexOf('/demo/cloudflare') + 1;
        expect(order.slice(start, start + chapter.length)).toEqual(chapter);
        for (const item of DEMO_ITEMS) if (item.parent) expect(demoAt(item.parent), item.to).toBeTruthy();
    });

    it('asks for an account only on a demo, or on a page of one', () => {
        for (const path of Object.keys(DEMO_ACCOUNT_GATES)) expect(demoAt(path), path).toBeTruthy();
    });
});
