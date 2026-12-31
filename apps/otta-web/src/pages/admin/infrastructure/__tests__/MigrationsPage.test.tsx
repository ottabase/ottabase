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
        renameColumns: [],
        addColumns: [],
        createIndexes: [],
        dropIndexes: [],
        runMigrations: [],
        doneMigrations: [],
        blockedColumns: [],
        blockedIndexes: [],
        leftoverColumns: [],
        refusingColumns: [],
        rebuildTables: [],
        problems: [],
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

const line = (name: string) => screen.getByText(name).closest('li')!.textContent;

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

    it('does not call a database settled while a leftover column makes a table refuse new rows', async () => {
        const columns = [{ table: 'todos', columns: ['mood'] }];
        server({ body: plan({ leftoverColumns: columns, refusingColumns: columns }) });
        render(<MigrationStatusPage />);
        await screen.findByText('One table refuses new rows');
        expect(screen.getByText(/because these must have a value: todos\.mood/)).toBeTruthy();
        expect(screen.queryByText(/It does no harm/)).toBeNull();
    });

    it('deletes only after the switch, a new look at the plan, and a promise that there is a backup', async () => {
        const leftover = { leftoverColumns: [{ table: 'todos', columns: ['mood'] }] };
        server(
            { body: plan(leftover) },
            {
                body: plan(
                    { ...leftover, rebuildTables: [{ table: 'todos', dropped: ['mood'], lost: [], sql: ['DROP'] }] },
                    true,
                ),
            },
            { body: { failures: [], changes: { 'columns dropped': ['todos.mood'] }, timestamp: 2 } },
            { body: plan() },
        );
        render(<MigrationStatusPage />);
        const toggle = await screen.findByRole('switch', { name: 'Let the next run delete it' });
        // Deleting is what loses the data of a column that was only renamed
        expect(screen.getByText('renameMap').parentElement!.textContent).toMatch(/^Was one of them renamed\?/);
        fireEvent.click(toggle);
        fireEvent.click(await screen.findByRole('button', { name: 'Delete 1 column' }));

        const confirm = await screen.findByRole('alertdialog');
        expect(confirm.textContent).toContain('A column that was only renamed belongs in renameMap instead.');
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

    it('says what a column will be called before it is renamed, and what became of it after', async () => {
        const step = { table: 'posts', from: 'body', to: 'content', sql: ['ALTER TABLE "posts" RENAME'] };
        server(
            { body: plan({ renameColumns: [{ ...step, copy: false }] }) },
            { body: { failures: [], changes: { 'columns renamed': ['posts.body -> content'] }, timestamp: 2 } },
            { body: plan() },
        );
        render(<MigrationStatusPage />);
        await screen.findByText('One column still has its old name');
        expect(line('body')).toMatch(/Rename.*becomes content, with its data$/);
        fireEvent.click(screen.getByRole('button', { name: 'Rename 1 column' }));
        await screen.findByText('The database caught up');
        expect(screen.getByText('Columns renamed')).toBeTruthy();
        expect(line('posts.body')).toMatch(/Done.*is now content, with its data$/);
    });

    it('does not ask for a delete that the plan leaves for the run after a copy', async () => {
        const copying = {
            renameColumns: [{ table: 'todos', from: 'mood', to: 'feeling', copy: true, sql: ['UPDATE "todos"'] }],
            leftoverColumns: [{ table: 'todos', columns: ['mood'] }],
        };
        server(
            { body: plan(copying) },
            { body: plan(copying, true) },
            { body: { failures: [], changes: {}, timestamp: 2 } },
            { body: plan() },
        );
        render(<MigrationStatusPage />);
        fireEvent.click(await screen.findByRole('switch', { name: 'Let the next run delete it' }));
        await screen.findByText(/loses nothing in the same run/);
        fireEvent.click(screen.getByRole('button', { name: 'Copy 1 column' }));
        await waitFor(() => expect(sent).toHaveLength(4));
        expect(sent[2]).toEqual({});
    });

    it('shows what is wrong with a rename before anything runs', async () => {
        const message = 'Failed to rename columns on posts: the table has no column "bodyText"';
        server({ body: plan({ problems: [{ table: 'posts', message }] }) });
        render(<MigrationStatusPage />);
        await screen.findByText('One rename needs a look');
        expect(screen.getByRole('alert').textContent).toBe(message);
        expect(screen.queryByText('The database matches the code')).toBeNull();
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
