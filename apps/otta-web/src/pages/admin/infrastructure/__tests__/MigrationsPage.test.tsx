import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MigrationStatusPage } from '../MigrationsPage';
import type { MigrationPreview } from '../migration-plan';

vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock('@ottabase/ottaorm/client', () => ({ useApiQuery: () => ({ data: undefined }) }));
vi.mock('@ottabase/ui-code-highlight', () => ({ CodeBlock: ({ code }: { code: string }) => <pre>{code}</pre> }));

const plan = (over: Partial<MigrationPreview['plan']> = {}, destructive = false): MigrationPreview => ({
    dryRun: true,
    plan: {
        tables: ['posts', 'todos'],
        otherTables: [],
        createTables: [],
        addColumns: [],
        createIndexes: [],
        runMigrations: [],
        doneMigrations: [],
        blockedColumns: [],
        leftoverColumns: [],
        rebuildTables: [],
        ...over,
    },
    pending: { tasks: [], packages: [] },
    destructive: { allowed: destructive, always: false },
    timestamp: 1,
});
const missing = plan({
    addColumns: [
        { table: 'posts', column: 'subtitle', type: 'text', sql: 'ALTER TABLE "posts" ADD COLUMN "subtitle" text' },
    ],
});

let sent: Record<string, unknown>[];
/** Answers in order; the last one stands for every request after it. */
function server(...answers: { status?: number; body: unknown }[]) {
    sent = [];
    vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string, init: RequestInit) => {
            const { status = 200, body } = answers[Math.min(sent.length, answers.length - 1)];
            sent.push(JSON.parse(String(init.body)));
            return Response.json(body, { status });
        }),
    );
}

describe('MigrationStatusPage', () => {
    beforeEach(() => window.history.replaceState(null, '', '/'));

    it('only asks when it opens, and when somebody checks again', async () => {
        server({ body: plan() });
        render(<MigrationStatusPage />);
        await screen.findByText('The database matches the code');
        fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
        await waitFor(() => expect(sent).toHaveLength(2));
        expect(sent.every((body) => body.dryRun === true)).toBe(true);
    });

    it('runs what the button names, then looks at what is left', async () => {
        server(
            { body: missing },
            { body: { failures: [], changes: { 'columns added': ['posts.subtitle'] }, timestamp: 2 } },
            { body: plan() },
        );
        render(<MigrationStatusPage />);
        fireEvent.click(await screen.findByRole('button', { name: 'Add 1 column' }));
        await screen.findByText('The database caught up');
        expect(screen.getByText('posts.subtitle')).toBeTruthy();
        expect(sent).toEqual([{ dryRun: true }, {}, { dryRun: true }]);
    });

    it('deletes only after the switch, a new look at the plan, and a promise that there is a backup', async () => {
        const leftover = { leftoverColumns: [{ table: 'todos', columns: ['mood'] }] };
        server(
            { body: plan(leftover) },
            {
                body: plan(
                    { ...leftover, rebuildTables: [{ table: 'todos', dropped: ['mood'], sql: ['DROP'] }] },
                    true,
                ),
            },
            { body: { failures: [], changes: { 'columns dropped': ['todos.mood'] }, timestamp: 2 } },
            { body: plan() },
        );
        render(<MigrationStatusPage />);
        fireEvent.click(await screen.findByRole('switch', { name: 'Let the next run delete it' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Delete 1 column' }));

        const confirm = await screen.findByRole('alertdialog');
        const button = Array.from(confirm.querySelectorAll('button')).find((b) => b.textContent === 'Delete 1 column')!;
        expect(button.disabled).toBe(true);
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(button);
        await screen.findByText('The database caught up');
        expect(sent).toEqual([
            { dryRun: true },
            { dryRun: true, allowDestructive: true },
            { allowDestructive: true },
            { dryRun: true },
        ]);
    });

    it('asks for the secret once, and sends it with the check and with the run', async () => {
        server(
            { status: 401, body: { error: 'Unauthorized' } },
            { status: 401, body: { error: 'Unauthorized' } },
            { body: missing },
        );
        render(<MigrationStatusPage />);
        const field = await screen.findByLabelText('Migration secret');
        fireEvent.change(field, { target: { value: 'guess' } });
        fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
        await screen.findByText('That is not it.');
        fireEvent.change(screen.getByLabelText('Migration secret'), { target: { value: 'right' } });
        fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
        await screen.findByRole('button', { name: 'Add 1 column' });
        expect(sent.at(-1)).toEqual({ dryRun: true, secret: 'right' });
    });

    it('never takes the answer of a run for a plan', async () => {
        server({ body: { success: true, message: 'done', details: {} } });
        render(<MigrationStatusPage />);
        await screen.findByText(/it ran the migrations just now/);
        expect(screen.queryByText('The database matches the code')).toBeNull();
    });
});
