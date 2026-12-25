import { createModelHooks, useApiMutation, type QueryOptions } from '@ottabase/ottaorm/client';
import { Button, Checkbox, ConfirmDialog, Input, Skeleton, Spinner, cn } from '@ottabase/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface Todo {
    id: string;
    title: string;
    completed: boolean;
}

const todoHooks = createModelHooks<Todo>({ entityName: 'todos' });
/** One list, one key: every part that asks for exactly this shares one answer. */
const LIST: QueryOptions = { orderBy: 'createdAt', orderDirection: 'asc', limit: 50 };
const LOCAL = { meta: { errorPresentation: 'local' } } as const;

/** Reads the same list as the one above it, and causes no request of its own. */
export function TodoTally() {
    const { data, isFetching } = todoHooks.useList(LIST, LOCAL);
    const { invalidateList } = todoHooks.useInvalidate();
    const left = data?.filter((todo) => !todo.completed).length ?? 0;
    return (
        <>
            <span className="text-sm text-muted-foreground">
                {!data
                    ? 'Counting'
                    : data.length === 0
                      ? 'Nothing on the list'
                      : left === 0
                        ? 'All done'
                        : `${left} of ${data.length} left to do`}
                , counted from the same answer
            </span>
            <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                disabled={isFetching}
                onClick={() => void invalidateList(LIST)}
            >
                {isFetching && <Spinner />}
                Ask again
            </Button>
        </>
    );
}

export function TodoList() {
    const queryClient = useQueryClient();
    const key = todoHooks.queryKeys.list(LIST);
    const patchList = (change: (todos: Todo[]) => Todo[]) =>
        queryClient.setQueryData<Todo[]>(key, (todos) => change(todos ?? []));

    const { data: todos, error, refetch } = todoHooks.useList(LIST, LOCAL);
    const create = todoHooks.useCreate({ onSuccess: (todo) => patchList((all) => [...all, todo]) });
    const update = todoHooks.useUpdate({
        // The tick shows at once; if the server says no, it goes back
        onMutate: ({ id, data }) => {
            patchList((all) => all.map((todo) => (todo.id === id ? { ...todo, ...data } : todo)));
            return {};
        },
        onError: (_error, { id, data }) =>
            patchList((all) => all.map((todo) => (todo.id === id ? { ...todo, completed: !data.completed } : todo))),
        meta: { errorPresentation: 'global' },
    });
    const remove = todoHooks.useDelete({
        onSuccess: (_done, id) => patchList((all) => all.filter((todo) => todo.id !== id)),
    });
    const setUp = useApiMutation<{ success: boolean }>({
        endpoint: '/api/ottaorm/init',
        method: 'POST',
        invalidateKeys: [['todos']],
    });

    const [title, setTitle] = useState('');
    const [doomed, setDoomed] = useState<Todo | null>(null);
    // On their way to the server: a list, so typing the next one never waits for the last
    const [adding, setAdding] = useState<{ key: number; title: string }[]>([]);
    const add = async (event: FormEvent) => {
        event.preventDefault();
        const text = title.trim();
        if (!text) return;
        const key = Date.now();
        setTitle('');
        setAdding((all) => [...all, { key, title: text }]);
        try {
            await create.mutateAsync({ title: text });
        } catch {
            // The app has said why; give the words back unless something else is being typed
            setTitle((typing) => typing || text);
        }
        setAdding((all) => all.filter((one) => one.key !== key));
    };

    if (error) {
        return (
            <div className="flex flex-col items-start gap-3 p-5" role="alert">
                <p className="text-sm font-medium">The list could not be read</p>
                <p className="text-sm text-muted-foreground">
                    {error.message}. On a new database the tables may not be there yet.
                </p>
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => void refetch()}>
                        Try again
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={setUp.isPending}
                        onClick={() => {
                            const secret = new URLSearchParams(window.location.search).get('secret');
                            setUp.mutate(secret ? { secret } : {});
                        }}
                    >
                        {setUp.isPending && <Spinner />}
                        Set up the tables
                    </Button>
                </div>
                {setUp.error && <p className="text-sm text-destructive-text">{setUp.error.message}</p>}
            </div>
        );
    }

    return (
        <div className="flex min-w-0 flex-col">
            <form onSubmit={add} className="flex gap-2 border-b p-3">
                <Input
                    aria-label="New todo"
                    placeholder="What needs doing?"
                    value={title}
                    maxLength={120}
                    onChange={(event) => setTitle(event.target.value)}
                />
                <Button type="submit" size="icon" aria-label="Add" disabled={!title.trim()}>
                    <Plus />
                </Button>
            </form>
            <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
                {!todos &&
                    [60, 42, 74].map((width) => (
                        <li key={width} className="flex h-10 items-center gap-3 px-2">
                            <Skeleton className="size-4 rounded-sm" />
                            <Skeleton className="h-3.5" style={{ width: `${width}%` }} />
                        </li>
                    ))}
                {todos?.map((todo) => (
                    <li
                        key={todo.id}
                        className="group flex min-h-10 items-center gap-3 rounded-sm pl-2 pr-1 duration-normal ease-theme hover:bg-muted motion-safe:animate-in motion-safe:fade-in-0"
                    >
                        <Checkbox
                            id={`todo-${todo.id}`}
                            checked={todo.completed}
                            onCheckedChange={(value) =>
                                update.mutate({ id: todo.id, data: { completed: value === true } })
                            }
                        />
                        <label
                            htmlFor={`todo-${todo.id}`}
                            className={cn(
                                'min-w-0 flex-1 cursor-pointer break-words py-2 text-sm transition-colors duration-normal',
                                todo.completed && 'text-muted-foreground line-through decoration-input',
                            )}
                        >
                            {todo.title}
                        </label>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${todo.title}`}
                            onClick={() => setDoomed(todo)}
                            className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                        >
                            <Trash2 />
                        </Button>
                    </li>
                ))}
                {adding.map((one) => (
                    <li key={one.key} className="flex min-h-10 items-center gap-3 px-2 text-sm text-muted-foreground">
                        <Spinner className="size-4" />
                        {one.title}
                    </li>
                ))}
                {todos?.length === 0 && adding.length === 0 && (
                    <li className="flex h-full min-h-40 flex-col items-center justify-center gap-1 px-6 text-center">
                        <span className="text-sm font-medium">Your list is empty</span>
                        <span className="text-balance text-sm text-muted-foreground">
                            Add something above. It is saved to D1, and only you can see it.
                        </span>
                    </li>
                )}
            </ul>
            <ConfirmDialog
                open={Boolean(doomed)}
                onOpenChange={(open) => !open && setDoomed(null)}
                title="Delete this todo?"
                description={doomed ? `“${doomed.title}” will be gone for good.` : ''}
                confirmLabel="Delete todo"
                tone="destructive"
                onConfirm={() => {
                    if (doomed) remove.mutate(doomed.id);
                    setDoomed(null);
                }}
            />
        </div>
    );
}
