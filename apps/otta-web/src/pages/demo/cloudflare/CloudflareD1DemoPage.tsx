import { api } from '@/lib/api';
import {
    Button,
    Checkbox,
    cn,
    ConfirmDialog,
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
    SkeletonRows,
    TickLine,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Database, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { CallLog, literal, ModeTag, useCalls, useOwnerMode, Wire } from './service';

const ENDPOINT = '/api/cloudflare/d1';

interface Todo {
    id: string;
    title: string;
    completed: boolean;
}

const SAMPLE: Todo[] = [
    { id: 'b7f1', title: 'Damp the cotton for FH-1042', completed: false },
    { id: '2c90', title: 'Call Marie about the monogram', completed: false },
    { id: 'e415', title: 'Mix the oxide green', completed: true },
];

const isTodo = (value: unknown): value is Todo => typeof value === 'object' && value !== null && 'id' in value;
const inSql = (text: string) => `'${text.replace(/'/g, "''")}'`;

const SQL = {
    create: [
        'CREATE TABLE IF NOT EXISTS todos (',
        '  id TEXT PRIMARY KEY,',
        '  title TEXT NOT NULL,',
        '  completed INTEGER NOT NULL DEFAULT 0,',
        '  user_id TEXT,',
        '  created_at INTEGER NOT NULL,',
        '  updated_at INTEGER NOT NULL',
        ');',
    ].join('\n'),
    list: 'SELECT * FROM todos\nORDER BY created_at DESC\nLIMIT 100;',
    add: (title: string) => `INSERT INTO todos\n  (id, title, completed, …)\nVALUES\n  (?, ${inSql(title)}, 0, …);`,
    set: (todo: Todo) =>
        `UPDATE todos\nSET completed = ${todo.completed ? 0 : 1}, updated_at = ?\nWHERE id = ${inSql(todo.id)};`,
    remove: (todo: Todo) => `DELETE FROM todos\nWHERE id = ${inSql(todo.id)};`,
};

export function CloudflareD1DemoPage() {
    const mode = useOwnerMode();
    const { calls, busy, call } = useCalls(mode);
    const [todos, setTodos] = useState<Todo[] | null>(null);
    const [ready, setReady] = useState(false);
    const [title, setTitle] = useState('');
    const [sql, setSql] = useState(SQL.create);
    const kept = useRef(SAMPLE);
    const started = useRef(false);

    const list = useCallback(async () => {
        const answer = await call<{ todos?: unknown[] }>(
            { verb: 'Select', on: 'todos', note: (found) => `${found.todos?.length ?? 0} rows` },
            () => api(`${ENDPOINT}/todos`),
            () => ({ todos: kept.current }),
        );
        setTodos((before) => answer?.todos?.filter(isTodo) ?? before ?? []);
    }, [call]);

    const open = useCallback(async () => {
        const made = await call<{ info?: string }>(
            { verb: 'Create', on: 'todos', note: () => 'made, or already there' },
            () => api(`${ENDPOINT}/init`, { method: 'POST' }),
            () => ({}),
        );
        setReady(made !== undefined);
        if (made) await list();
        else setTodos([]);
    }, [call, list]);

    // The table is made on the first visit, so there is something to write to
    useEffect(() => {
        if (mode === 'checking' || started.current) return;
        started.current = true;
        void open();
    }, [mode, open]);

    const add = async () => {
        const text = title.trim();
        setSql(SQL.add(text));
        const answer = await call<{ todo: Todo }>(
            { verb: 'Insert', on: 'todos', note: () => 'one row more' },
            () => api(`${ENDPOINT}/todos`, { method: 'POST', body: { title: text } }),
            () => ({ todo: { id: Math.random().toString(16).slice(2, 6), title: text, completed: false } }),
        );
        if (!answer) return;
        setTodos((all) => [answer.todo, ...(all ?? [])]);
        kept.current = [answer.todo, ...kept.current];
        setTitle('');
    };

    const set = async (todo: Todo) => {
        setSql(SQL.set(todo));
        const answer = await call<{ todo: Todo }>(
            { verb: 'Update', on: todo.id, note: () => (todo.completed ? 'not done after all' : 'done') },
            () => api(`${ENDPOINT}/todos/${todo.id}`, { method: 'PATCH', body: { completed: !todo.completed } }),
            () => ({ todo: { ...todo, completed: !todo.completed } }),
        );
        if (!answer) return;
        const swap = (all: Todo[]) => all.map((one) => (one.id === todo.id ? { ...one, ...answer.todo } : one));
        setTodos((all) => swap(all ?? []));
        kept.current = swap(kept.current);
    };

    const remove = async (todo: Todo) => {
        setSql(SQL.remove(todo));
        const done = await call(
            { verb: 'Delete', on: todo.id, note: () => 'one row less' },
            () => api(`${ENDPOINT}/todos/${todo.id}`, { method: 'DELETE' }),
            () => ({}),
        );
        if (!done) return;
        const without = (all: Todo[]) => all.filter((one) => one.id !== todo.id);
        setTodos((all) => without(all ?? []));
        kept.current = without(kept.current);
    };

    const free = ready && busy === null;
    const done = todos?.filter((todo) => todo.completed).length ?? 0;
    const code = [
        "import { Todo } from '../ottabase/models/Todo';",
        '',
        `const todo = await Todo.create({ title: ${literal(title.trim() || 'Damp the cotton for FH-1042')} });`,
        '',
        "todo.set('completed', true);",
        'await todo.save();',
        '',
        "const newest = await Todo.where({}, { orderBy: 'createdAt', orderDirection: 'desc', limit: 100 });",
        'await Todo.delete(todo.id);',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="A SQLite database beside your Worker. Everything Ottabase remembers is in one of these."
                actions={<ModeTag mode={mode} />}
            />

            <Stage
                title="Change a row and read the statement"
                description={
                    mode === 'sample'
                        ? 'These rows live in the page. The live ones are in the app’s own database, so they are for the app’s owner.'
                        : 'A real table called todos in the app’s own database.'
                }
                code={code}
                language="ts"
                bleed
            >
                <Wire icon={Database} name="D1" busy={busy !== null} className="px-4 pb-8 pt-10" />
                <div className="grid items-start gap-x-10 gap-y-8 px-4 pb-10 sm:px-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <div className="flex min-w-0 flex-col gap-3">
                        <form
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (free && title.trim()) void add();
                            }}
                        >
                            <InputGroup>
                                <InputGroupInput
                                    aria-label="What has to be done"
                                    placeholder="What has to be done"
                                    value={title}
                                    onChange={(event) => setTitle(event.target.value)}
                                />
                                <InputGroupAddon align="inline-end">
                                    <InputGroupButton
                                        type="submit"
                                        size="icon-sm"
                                        variant="default"
                                        aria-label="Add it"
                                        disabled={!free || !title.trim()}
                                    >
                                        <Plus />
                                    </InputGroupButton>
                                </InputGroupAddon>
                            </InputGroup>
                        </form>
                        {todos === null ? (
                            <SkeletonRows label="Loading the rows" rows={3} lines={1} className="bg-card" />
                        ) : todos.length === 0 ? (
                            <div className="grid min-h-36 place-items-center rounded-xl border border-dashed border-input px-6 text-center text-sm text-muted-foreground">
                                {ready ? (
                                    'No rows yet. Write the first one above.'
                                ) : (
                                    <span className="flex flex-col items-center gap-3">
                                        The table could not be made.
                                        <Button variant="outline" size="sm" onClick={() => void open()}>
                                            Try again
                                        </Button>
                                    </span>
                                )}
                            </div>
                        ) : (
                            <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border bg-card shadow-xs">
                                {todos.map((todo) => (
                                    <li
                                        key={todo.id}
                                        className="flex min-h-12 animate-in items-center gap-3 pl-4 pr-2 duration-normal ease-theme fade-in"
                                    >
                                        <Checkbox
                                            id={`todo-${todo.id}`}
                                            checked={todo.completed}
                                            disabled={!free}
                                            onCheckedChange={() => void set(todo)}
                                        />
                                        <label
                                            htmlFor={`todo-${todo.id}`}
                                            className={cn(
                                                'min-w-0 flex-1 break-words py-2.5 text-sm transition duration-normal ease-theme',
                                                todo.completed && 'text-muted-foreground line-through',
                                            )}
                                        >
                                            {todo.title}
                                        </label>
                                        <ConfirmDialog
                                            tone="destructive"
                                            trigger={
                                                <Button
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    aria-label={`Delete ${todo.title}`}
                                                    title="Delete"
                                                    disabled={!free}
                                                >
                                                    <Trash2 className="draw-line" />
                                                </Button>
                                            }
                                            title="Delete this row"
                                            description={`“${todo.title}” leaves the table. This cannot be undone.`}
                                            primaryActionText="Delete the row"
                                            onConfirm={() => void remove(todo)}
                                        />
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="flex min-h-8 items-center gap-3 text-[0.8125rem] text-muted-foreground">
                            {todos && todos.length > 0 && (
                                <>
                                    <TickLine
                                        ticks={todos.map((todo) => ({
                                            id: todo.id,
                                            tone: todo.completed ? 'good' : 'off',
                                        }))}
                                        label={`${done} of ${todos.length} done`}
                                    />
                                    <span className="tabular-nums">
                                        {done} of {todos.length} done
                                    </span>
                                </>
                            )}
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                className="ml-auto"
                                aria-label="Read the table again"
                                title="Read the table again"
                                disabled={!free}
                                onClick={() => {
                                    setSql(SQL.list);
                                    void list();
                                }}
                            >
                                <RefreshCw className="draw-line" />
                            </Button>
                        </div>
                    </div>
                    <div className="flex min-w-0 flex-col gap-2">
                        <h3 className="text-sm font-medium">What that comes to in SQL</h3>
                        <CodeBlock code={sql} language="sql" />
                    </div>
                </div>
                <CallLog calls={calls} mode={mode} />
            </Stage>

            <Facts
                items={[
                    {
                        title: 'You write models',
                        text: 'OttaORM writes the statement, stamps the times and keeps each organization to its own rows.',
                    },
                    {
                        title: 'The table follows the model',
                        text: 'Add a field to the model and the migration that adds the column is written for you.',
                    },
                    {
                        title: 'The same on your machine',
                        text: 'Local development runs the same SQLite engine, with its rows in a folder of the project.',
                    },
                ]}
            />
        </div>
    );
}
