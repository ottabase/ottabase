import { describe, expect, it } from 'vitest';
import { ask, ASKERS, policySummaries, TABLES, tryWrite, whereClause } from '../rls/engine';

const as = (id: string) => ASKERS.find((asker) => asker.id === id)!.context;
const table = (model: string) => TABLES.find((entry) => entry.model === model)!;
const visible = (model: string, asker: string) => {
    const answer = ask(table(model), as(asker));
    return 'refused' in answer ? answer.refused : [...answer.visible];
};

// The page shows what the real engine answers. These cases are the claims it makes out loud.
describe('the row-level security page', () => {
    it('gives an author their own posts, an admin the organization, and a visitor nothing', () => {
        expect(visible('posts', 'kofi')).toEqual(['2', '3']);
        expect(visible('posts', 'mara')).toEqual(['1', '2', '3']);
        expect(visible('posts', 'visitor')).toMatch(/denied/i);
    });

    it('keeps to-dos personal, even from the platform owner', () => {
        expect(visible('todos', 'kofi')).toEqual(['1']);
        expect(visible('todos', 'you')).toEqual(['4']);
    });

    it('refuses roles to anyone but a platform admin, and refuses writes into another place', () => {
        expect(visible('roles', 'mara')).toMatch(/platform administrator/);
        expect(visible('roles', 'you')).toEqual(['1', '2']);
        expect(tryWrite(table('posts'), as('mara'))).toMatch(/tidewater/);
        expect(tryWrite(table('todos'), as('kofi'))).toMatch(/mara/);
    });

    it('writes a filter as SQL', () => {
        expect(whereClause({ organizationId: 'fernhill', userId: 'kofi' })).toBe(
            "organization_id = 'fernhill' and user_id = 'kofi'",
        );
        expect(whereClause({ id: ['a', 'b'], organizationId: null })).toBe(
            "id in ('a', 'b') and organization_id is null",
        );
    });

    it('describes every registered policy', () => {
        const policies = policySummaries();
        const of = (model: string) => policies.find((policy) => policy.model === model);
        expect(policies.length).toBeGreaterThan(20);
        expect(of('scheduled_tasks')?.who).toBe('Platform admins only');
        expect(of('verification_tokens')).toMatchObject({ who: 'Nobody, through the API', readOnly: true });
        expect(of('audit_logs')).toMatchObject({ columns: ['organization_id'], readOnly: true });
        expect(of('menus')?.needs).toEqual(['brand:edit']);
    });
});
