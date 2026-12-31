// @vitest-environment jsdom
// The wizard's own script, run in a page against a stand-in for /__bootstrap__/api.
// What matters here: the line is progress, so it may only move when the API said a step is done.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderLockedPage, renderMaintenancePage, renderReseedPage, renderWizardPage } from '../pages';
import type { PlatformStateResult } from '../types';

const state: PlatformStateResult = {
    state: 'UNINITIALIZED',
    source: 'probe',
    panic: false,
    reason: 'fresh',
    bindings: { d1: true, kv: true, r2: true, r2Private: true, r2Vault: true, queue: true, assets: true },
};

type Answer = { status?: number; body: unknown } | 'offline';
type Database = { tableCount: number; roleCount: number; userCount: number };

/** Puts the page's markup in the document and runs its inline scripts, as a browser would. */
async function open(
    answers: Record<string, Answer>,
    database: Database = { tableCount: 0, roleCount: 0, userCount: 0 },
    envConfig: Record<string, boolean> = { bootstrapOwnerSecret: true },
) {
    const calls: string[] = [];
    vi.stubGlobal(
        'fetch',
        vi.fn(async (path: string) => {
            const name = path.split('/').pop()!;
            calls.push(name);
            const answer: Answer =
                name === 'status'
                    ? { body: { state: 'UNINITIALIZED', bindings: state.bindings, envConfig, database } }
                    : answers[name];
            if (answer === 'offline') throw new TypeError('Failed to fetch');
            const status = answer.status ?? 200;
            return { ok: status < 400, status, text: async () => JSON.stringify(answer.body) };
        }),
    );
    Element.prototype.scrollIntoView = vi.fn();
    const page = new DOMParser().parseFromString(renderWizardPage(state), 'text/html');
    const scripts = [...page.body.querySelectorAll('script')].map((script) => script.textContent ?? '');
    page.querySelectorAll('script').forEach((script) => script.remove());
    document.body.innerHTML = page.body.innerHTML;
    // One scope for all of them: later scripts call functions the first one declares.
    new Function(scripts.join('\n;\n'))();
    await vi.waitFor(() => expect(calls).toContain('status'));
    await new Promise((resolve) => setTimeout(resolve));
    return calls;
}

const el = (id: string) => document.getElementById(id)!;
const drawn = () => Number(el('figure').style.getPropertyValue('--drawn'));
const hidden = (id: string) => el(id).classList.contains('is-hidden');
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

const created = { success: true, autoInit: { tablesCreated: ['users', 'roles'], failures: [], columnsBlocked: [] } };

describe('the line in the setup wizard', () => {
    it('is not begun on a fresh install, and grows when the API confirms a step', async () => {
        await open({ init: { body: created }, seed: { body: { success: true, roles: { created: ['owner'] } } } });
        expect(drawn()).toBe(0);
        expect(el('figure')).toHaveAttribute('data-empty', 'true');

        el('btn-init').click();
        expect(drawn()).toBe(0); // Only asked so far.
        expect(el('figure')).toHaveAttribute('data-busy', 'true');
        await settle();
        const afterTables = drawn();
        expect(afterTables).toBeGreaterThan(0);
        expect(el('figure')).not.toHaveAttribute('data-busy');

        el('next-0').click();
        expect(hidden('panel-1')).toBe(false);
        el('btn-seed').click();
        await settle();
        expect(drawn()).toBeGreaterThan(afterTables);
        expect(drawn()).toBeLessThan(1);
    });

    it('stays where it was when a step fails, and says what to do', async () => {
        await open({ init: 'offline' });
        el('btn-init').click();
        await settle();
        expect(drawn()).toBe(0);
        expect(el('alert-0').textContent).toContain('The worker did not answer');
        expect(el('btn-init').textContent).toBe('Try again');
        expect(hidden('next-0')).toBe(true);
    });

    it('sends a refused token back to the field it came from', async () => {
        await open({ init: { status: 401, body: { success: false, error: 'Unauthorized' } } });
        el('btn-init').click();
        await settle();
        expect(el('bootstrap-secret')).toHaveAttribute('aria-invalid', 'true');
        expect(document.activeElement).toBe(el('bootstrap-secret'));
        expect(drawn()).toBe(0);
    });

    const partial = { body: { success: true, autoInit: { tablesCreated: ['users'], columnsBlocked: ['posts.slug'] } } };

    it('stops short of a step that finished with errors, also after the reader goes on without it', async () => {
        await open({ init: partial, seed: { body: { success: true, roles: { created: ['owner'] } } } });
        el('btn-init').click();
        await settle();
        const short = drawn();
        expect(short).toBeGreaterThan(0);
        el('next-0').click();
        expect(drawn()).toBe(short);
        el('btn-seed').click();
        await settle();
        expect(drawn()).toBe(short);
        expect(el('marker-0').textContent).toBe('!');
    });

    it('does not move forward when the second try fails, and is put right by one that works', async () => {
        const answers: Record<string, Answer> = { init: partial };
        await open(answers);
        el('btn-init').click();
        await settle();
        const short = drawn();
        answers.init = 'offline';
        el('btn-init').click();
        await settle();
        expect(drawn()).toBe(short);

        answers.init = { body: created };
        el('btn-init').click();
        await settle();
        expect(drawn()).toBeGreaterThan(short);
        expect(el('marker-0').textContent).toBe('✓');
        expect(el('next-0').textContent).toBe('Go on to roles');
        expect(el('next-0').className).toBe('btn btn-primary');
        expect(hidden('btn-init')).toBe(true);
    });

    it('does not tick a step that finished with errors, but lets the reader go on', async () => {
        await open({ init: partial });
        el('btn-init').click();
        await settle();
        expect(el('marker-0').textContent).toBe('!');
        expect(el('next-0').textContent).toBe('Continue anyway');
        expect((el('next-0') as HTMLButtonElement).disabled).toBe(false);
        expect(el('btn-init').textContent).toBe('Run again');
        expect(el('log-init').textContent).toContain('NOT NULL without a default: posts.slug');
    });

    it('ticks the step when a column the code no longer has was kept, and names the column', async () => {
        const kept = { columnsKept: ['users.nickname'], errors: ['Detected removed columns on users: nickname'] };
        await open({ init: { body: { success: true, autoInit: { ...created.autoInit, ...kept } } } });
        el('btn-init').click();
        await settle();
        expect(el('marker-0').textContent).toBe('✓');
        expect(hidden('btn-init')).toBe(true);
        expect(el('log-init').textContent).toContain('Kept columns the code no longer has: users.nickname');
    });

    it('does not tick the step when a kept column makes a table refuse new rows', async () => {
        const refusing = { columnsKept: ['users.nickname'], columnsRefusing: ['users.nickname'] };
        await open({ init: { body: { success: true, autoInit: { ...created.autoInit, ...refusing } } } });
        el('btn-init').click();
        await settle();
        expect(el('marker-0').textContent).not.toBe('✓');
        expect(el('next-0').textContent).toBe('Continue anyway');
        expect(el('log-init').textContent).toContain('New rows are refused');
    });

    it('is whole, and the steps are sealed, once the platform is launched', async () => {
        const calls = await open(
            { finalize: { body: { success: true, summary: { tables: 25, users: 1, roles: 6 } } } },
            { tableCount: 25, roleCount: 6, userCount: 1 },
        );
        expect(hidden('panel-3')).toBe(false);
        await settle();
        el('btn-finalize').click();
        await settle();
        expect(drawn()).toBe(1);
        expect(hidden('panel-done')).toBe(false);
        el('rail-0').click();
        expect(hidden('panel-0')).toBe(true);
        expect(calls).not.toContain('init');
    });

    it('writes server text as text, never as markup', async () => {
        const hostile = '<img src=x onerror=alert(1)>';
        await open({ init: { status: 500, body: { success: false, error: hostile } } });
        el('btn-init').click();
        await settle();
        expect(document.querySelector('img')).toBeNull();
        expect(el('alert-0').textContent).toContain(hostile);
        expect(el('log-init').textContent).toContain(hostile);
    });

    it('asks for no token where none is set', async () => {
        await open({});
        expect(el('token-card').classList.contains('is-open')).toBe(false);
        await open({}, undefined, { bootstrapOwnerSecret: false });
        expect(el('token-card').classList.contains('is-open')).toBe(true);
        expect(el('token-hint').textContent).toContain('none is needed');
    });
});

describe('the line on the other pages', () => {
    it('shows the state the platform is really in', () => {
        const ready: PlatformStateResult = { ...state, state: 'READY', source: 'db' };
        expect(renderReseedPage(ready)).toContain('style="--drawn:1"');
        expect(renderReseedPage(state)).toContain('style="--drawn:0" data-empty="true"');
        expect(renderLockedPage(ready)).toContain('style="--drawn:0" data-empty="true"');
        // Waiting for the database: neither whole nor gone.
        expect(renderMaintenancePage(ready)).toContain('style="--drawn:0.6" data-busy="true"');
    });
});
