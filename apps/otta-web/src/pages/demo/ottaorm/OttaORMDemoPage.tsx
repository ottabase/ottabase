/**
 * OttaORM demo: a list that is really saved, pages that are fetched before they are asked for, and what the server says
 * no to. The requests beside each are the ones being made.
 */
import { useSession } from '@/lib/auth';
import { isApiClientError, useApiClient, type ApiClientRequestOptions } from '@ottabase/ottaorm/client';
import { Button, Empty, EmptyContent, EmptyDescription, EmptyIcon, EmptyTitle, StatusChip } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { Database } from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { PostPages } from './PostPages';
import { Requests, WatchRequests } from './Requests';
import { TodoList, TodoTally } from './TodoList';

function Todos() {
    return (
        <WatchRequests>
            <Stage
                title="A list that saves itself"
                description="Add something and tick it off. The hooks do the asking, the caching and the asking again."
                bleed
                className="bg-card"
                code={[
                    "import { createModelHooks } from '@ottabase/ottaorm/client';",
                    '',
                    "const todos = createModelHooks<Todo>({ entityName: 'todos' });",
                    '',
                    "const { data } = todos.useList({ orderBy: 'createdAt' });",
                    'const create = todos.useCreate();',
                    'const update = todos.useUpdate();',
                    'const remove = todos.useDelete();',
                    '',
                    "create.mutate({ title: 'Water the ferns' });",
                    'update.mutate({ id, data: { completed: true } });',
                ].join('\n')}
                controls={<TodoTally />}
            >
                <div className="grid lg:h-96 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
                    <TodoList />
                    <Requests className="max-lg:h-56 max-lg:border-t lg:border-l" />
                </div>
            </Stage>
        </WatchRequests>
    );
}

function Posts() {
    return (
        <WatchRequests>
            <Stage
                title="Here before you ask"
                description="Rest the pointer on a title and its post is fetched. Open it and there is nothing left to wait for."
                bleed
                className="bg-card"
                code={[
                    "const posts = createModelHooks<Post>({ entityName: 'posts' });",
                    '',
                    "const { data, fetchNextPage, hasNextPage } = posts.useInfiniteList({ orderBy: 'createdAt' }, 4);",
                    'const { prefetchDetail } = posts.usePrefetch();',
                    '',
                    '<button onPointerEnter={() => prefetchDetail(post.id)}>{post.title}</button>',
                ].join('\n')}
            >
                <div className="grid lg:min-h-64 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
                    <PostPages />
                    <Requests className="max-lg:h-48 max-lg:border-t lg:border-l" />
                </div>
            </Stage>
        </WatchRequests>
    );
}

// ── No, and why ──────────────────────────────────────────────

const REFUSALS: { ask: string; why: string; path: string; options?: ApiClientRequestOptions }[] = [
    {
        ask: 'Read everyone’s accounts',
        why: 'The User model closes the general route. People reach their own account through /api/users/me.',
        path: '/api/ottaorm/users',
    },
    {
        ask: 'Save a todo with no title',
        why: 'The rule is in the model, so a form, a script and an agent all meet it.',
        path: '/api/ottaorm/todos',
        options: { method: 'POST', body: { title: '' } },
    },
    {
        ask: 'Write a field it does not have',
        why: 'Only fields the model marks as editable can be written.',
        path: '/api/ottaorm/todos',
        options: { method: 'POST', body: { title: 'Water the ferns', colour: 'green' } },
    },
    {
        ask: 'Open a record that is not yours',
        why: 'Missing and not yours get the same answer, so nobody can go looking for ids.',
        path: '/api/ottaorm/todos/somebody-elses',
    },
];

function Refusals() {
    const api = useApiClient();
    const [asked, setAsked] = useState<number | null>(null);
    const [answer, setAnswer] = useState<{ status: number; body: string } | null>(null);
    const ask = async (index: number) => {
        const { path, options } = REFUSALS[index];
        setAsked(index);
        setAnswer(null);
        try {
            const body = await api(path, options);
            setAnswer({ status: 200, body: JSON.stringify(body, null, 4) });
        } catch (error) {
            if (!isApiClientError(error)) return setAnswer({ status: 0, body: String(error) });
            const { code, message, fieldErrors, hint } = error;
            setAnswer({ status: error.status, body: JSON.stringify({ code, message, fieldErrors, hint }, null, 4) });
        }
    };
    const request = asked === null ? null : REFUSALS[asked];

    return (
        <Stage
            title="What the server says no to"
            description="Rules sit on the model, behind the API. Ask for something you should not get."
            bleed
            className="bg-card"
            code={[
                'export class Todo extends BaseModel {',
                "    static entity = 'todos';",
                '    static table = todosTable;',
                '',
                '    protected static fields = {',
                '        title: {',
                "            type: 'string',",
                '            editable: true,',
                "            validation: { rules: 'required', messages: { required: 'Title is required' } },",
                '        },',
                "        createdAt: { type: 'date', editable: false },",
                '    };',
                '}',
            ].join('\n')}
        >
            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
                <ul>
                    {REFUSALS.map(({ ask: text, why }, index) => (
                        <li key={text} className="border-b last:border-b-0 max-lg:last:border-b">
                            <button
                                type="button"
                                aria-pressed={asked === index}
                                onClick={() => void ask(index)}
                                className="flex w-full flex-col gap-0.5 px-5 py-4 text-left transition-colors duration-fast ease-theme -outline-offset-2 hover:bg-muted aria-pressed:bg-accent"
                            >
                                <span className="text-sm font-medium">{text}</span>
                                <span className="text-pretty text-sm text-muted-foreground">{why}</span>
                            </button>
                        </li>
                    ))}
                </ul>
                <div
                    data-brand-scope="terminal"
                    aria-live="polite"
                    className="flex min-h-56 min-w-0 flex-col bg-background font-mono text-[0.8125rem] text-foreground lg:border-l"
                >
                    <p className="flex min-h-11 items-center justify-between gap-3 border-b px-4 text-muted-foreground">
                        <span className="truncate">
                            {request
                                ? `${request.options?.method ?? 'GET'} ${request.path.replace('/api/ottaorm', '')}`
                                : 'The answer'}
                        </span>
                        {answer && (
                            <StatusChip tone={answer.status >= 400 || !answer.status ? 'red' : 'green'}>
                                {answer.status || 'Failed'}
                            </StatusChip>
                        )}
                    </p>
                    <div
                        key={asked}
                        className="whitespace-pre-wrap break-words p-4 leading-relaxed duration-normal ease-theme motion-safe:animate-in motion-safe:fade-in-0"
                    >
                        {answer?.body ??
                            (request ? '…' : <span className="text-muted-foreground">Pick a question</span>)}
                    </div>
                </div>
            </div>
        </Stage>
    );
}

export function OttaORMDemoPage() {
    const { isAuthenticated, isInitialized, isLoading } = useSession();
    // The snapshot kept in the browser may be out of date: ask for nothing until the server has confirmed the session
    const canAsk = isInitialized && isAuthenticated && !isLoading;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="A class for each table, holding its fields, its rules and its words. The API, the hooks, the forms and the tables all come from it." />
            {canAsk ? (
                <>
                    <Todos />
                    <Posts />
                    <Refusals />
                </>
            ) : isInitialized && !isLoading ? (
                <Empty className="rounded-2xl border bg-background py-16">
                    <EmptyIcon>
                        <Database />
                    </EmptyIcon>
                    <EmptyTitle>Sign in to try it on real tables</EmptyTitle>
                    <EmptyDescription>What you write here is saved, and belongs to you.</EmptyDescription>
                    <EmptyContent>
                        <Button asChild>
                            <Link to="/login">Sign in</Link>
                        </Button>
                    </EmptyContent>
                </Empty>
            ) : (
                <div className="h-96 rounded-2xl border bg-background" aria-hidden="true" />
            )}
            <Facts
                items={[
                    {
                        title: 'One class, once',
                        text: 'Fields, validation, defaults and labels live on the model. Nothing repeats them in the API or in the form.',
                    },
                    {
                        title: 'Rows know their owner',
                        text: 'Every request carries the person and the workspace, and the model filters by them without being asked.',
                    },
                    {
                        title: 'Many readers, one request',
                        text: 'Two parts that want the same list share the answer. A write refreshes everything that read it.',
                    },
                    {
                        title: 'Retries only when it helps',
                        text: 'A timeout is tried again, at most twice. A no from the server is taken as a no.',
                    },
                    {
                        title: 'Cleared at the door',
                        text: 'Change the account or the workspace and the cache starts empty, so nobody sees the last one’s rows.',
                    },
                    {
                        title: 'Behaviour goes on it too',
                        text: 'await todo.complete(), await Todo.incomplete(). The verbs of the app are methods, not scattered queries.',
                    },
                ]}
            />
        </div>
    );
}
