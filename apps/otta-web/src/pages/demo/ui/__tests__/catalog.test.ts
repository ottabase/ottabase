import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as kit from '@ottabase/ui';
import { describe, expect, it } from 'vitest';
import { answers, EXHIBITS, exhibitOf, KIT, nameOfSlot } from '../catalog';

const EXAMPLES = import.meta.glob<string>('../examples/*.tsx', { eager: true, query: '?raw', import: 'default' });
const sourceOf = (id: string) => EXAMPLES[`../examples/${id}.tsx`];

/** The kit's own entry, read as text, so types and values are told apart without running anything. */
const UI = resolve(__dirname, '../../../../../../../packages/ui/components/ui');
const index = readFileSync(resolve(UI, 'index.ts'), 'utf8');
const hooks = readFileSync(resolve(UI, 'hooks.ts'), 'utf8');
const named = [...index.matchAll(/export\s*\{([\s\S]*?)\}\s*from/g)].flatMap((match) =>
    match[1]
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
);
const values = [
    ...named.filter((name) => !name.startsWith('type ')),
    ...[...hooks.matchAll(/^export function (\w+)/gm)].map((match) => match[1]),
];

/** Named in an example's own code, not in a comment or a sentence. */
const uses = (source: string, name: string) => new RegExp(`(?<![\\w'-])${name}(?![\\w-])`).test(source);

describe('the kit page', () => {
    it('reads the kit’s real exports', () => {
        expect(values.length).toBeGreaterThan(350);
        // The text and the module agree, so nothing slips past the reading of the text
        for (const name of values) expect(kit, name).toHaveProperty(name);
    });

    it('shows every export of the kit', () => {
        expect(values.filter((name) => !exhibitOf(name))).toEqual([]);
    });

    it('names nothing the kit does not have', () => {
        // On entries of their own
        const elsewhere = new Set(['toast', 'JsonEditor']);
        const listed = EXHIBITS.flatMap((exhibit) => [...exhibit.exports, ...(exhibit.inside ?? [])]);
        expect(listed.filter((name) => !values.includes(name) && !elsewhere.has(name))).toEqual([]);
        expect(listed.filter((name, at) => listed.indexOf(name) !== at)).toEqual([]);
    });

    it.each(EXHIBITS.map((exhibit) => [exhibit.id, exhibit] as const))(
        '%s uses what it says it shows',
        (id, exhibit) => {
            const source = sourceOf(id);
            expect(source, `examples/${id}.tsx`).toBeTruthy();
            expect(exhibit.exports.filter((name) => !uses(source, name))).toEqual([]);
        },
    );

    it('has one link per exhibit, and no example without one', () => {
        const ids = [...KIT.map((group) => group.id), ...EXHIBITS.map((exhibit) => exhibit.id)];
        expect(new Set(ids).size).toBe(ids.length);
        expect(
            Object.keys(EXAMPLES)
                .map((path) => path.replace(/^.*\/|\.tsx$/g, ''))
                .sort(),
        ).toEqual(EXHIBITS.map((exhibit) => exhibit.id).sort());
    });

    it('gives away code that runs outside this app', () => {
        for (const [path, source] of Object.entries(EXAMPLES)) {
            const from = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
            expect(
                from.filter(
                    (name) =>
                        !/^(react|react-hook-form|zod|lucide-react|@hookform\/.*|@ottabase\/ui(\/.*)?)$/.test(name),
                ),
                path,
            ).toEqual([]);
        }
    });
});

describe('finding a piece', () => {
    const found = (query: string) => EXHIBITS.filter((exhibit) => answers(exhibit, query)).map((exhibit) => exhibit.id);

    it('by the name of any part', () => {
        expect(found('SelectTrigger')).toEqual(['select']);
        expect(found('useGlide')).toEqual(['glide']);
    });

    it('by another word for it', () => {
        expect(found('modal')).toEqual(['dialog']);
        expect(found('faq')).toEqual(['accordion']);
    });

    it('by the stamp it leaves on the page', () => {
        expect(nameOfSlot('card-title')).toBe('CardTitle');
        expect(nameOfSlot('count')).toBe('CountBadge');
        expect(nameOfSlot('not-a-piece')).toBeUndefined();
    });
});
