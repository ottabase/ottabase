import { useAtomValue } from 'jotai';
import { appIdAtom, organizationIdAtom, userAtom } from '@/ottabase/state/appState';
import {
    isApiClientError,
    OttaQueryProvider,
    useApiClient,
    type ApiClientFunction,
    type ApiClientRequestOptions,
} from '@ottabase/ottaorm/client';
import { cn } from '@ottabase/ui';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface Request {
    id: number;
    method: string;
    path: string;
    /** Undefined while the answer is on its way. */
    ms?: number;
    /** Only when it was refused: a client is handed the record, not the number. */
    refused?: number;
}

const RequestsContext = createContext<Request[]>([]);
let nextId = 0;

/**
 * A cache of its own for what is inside, over the site's own API client, with a note taken of every request. What it
 * shows is what happened: nothing here is staged.
 */
export function WatchRequests({ children }: { children: ReactNode }) {
    const api = useApiClient();
    const appId = useAtomValue(appIdAtom);
    const organizationId = useAtomValue(organizationIdAtom);
    const user = useAtomValue(userAtom);
    const [requests, setRequests] = useState<Request[]>([]);

    const watched = useMemo(() => {
        const call = async (endpoint: string, options?: ApiClientRequestOptions | string) => {
            const id = ++nextId;
            const started = performance.now();
            const method = typeof options === 'string' ? options : (options?.method ?? 'GET');
            const settle = (more: Partial<Request>) =>
                setRequests((all) =>
                    all.map((one) =>
                        one.id === id ? { ...one, ms: Math.round(performance.now() - started), ...more } : one,
                    ),
                );
            setRequests((all) => [{ id, method, path: endpoint }, ...all].slice(0, 40));
            try {
                const result = await api(endpoint, options as ApiClientRequestOptions);
                settle({});
                return result;
            } catch (error) {
                settle({ refused: isApiClientError(error) ? error.status : 0 });
                throw error;
            }
        };
        return call as ApiClientFunction;
    }, [api]);

    return (
        <OttaQueryProvider
            apiClient={watched}
            visibilityScope={{
                appId: appId ?? '',
                organizationId: organizationId ?? null,
                principalId: user?.id ?? null,
            }}
        >
            <RequestsContext.Provider value={requests}>{children}</RequestsContext.Provider>
        </OttaQueryProvider>
    );
}

/** "/api/ottaorm/todos?orderBy=createdAt" → "/todos?orderBy=createdAt", with a record's id cut to its first letters. */
const shortPath = (path: string) =>
    decodeURIComponent(path)
        .replace('/api/ottaorm', '')
        .replace(/([0-9a-f]{8})-[0-9a-f-]{27}/, '$1…');

/** The requests as they went out, newest first. */
export function Requests({ className }: { className?: string }) {
    const requests = useContext(RequestsContext);
    return (
        <div
            data-brand-scope="terminal"
            className={cn('flex min-w-0 flex-col bg-background font-mono text-[0.8125rem] text-foreground', className)}
        >
            <p className="flex justify-between border-b px-4 py-3 text-muted-foreground">
                Requests
                <span className="tabular-nums">{requests.length}</span>
            </p>
            <ol className="min-h-0 flex-1 overflow-y-auto py-2" aria-live="off">
                {requests.map(({ id, method, path, ms, refused }) => (
                    <li
                        key={id}
                        className="grid grid-cols-[3.75rem_minmax(0,1fr)_auto] gap-x-3 px-4 py-1 duration-normal ease-theme motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1"
                    >
                        <span className={method === 'GET' ? 'text-muted-foreground' : 'text-success-text'}>
                            {method}
                        </span>
                        <span className="truncate" title={path}>
                            {shortPath(path)}
                        </span>
                        <span
                            className={cn(
                                'tabular-nums text-muted-foreground',
                                refused !== undefined && 'text-destructive-text',
                            )}
                        >
                            {refused || (ms === undefined ? '…' : `${ms} ms`)}
                        </span>
                    </li>
                ))}
                {requests.length === 0 && <li className="px-4 py-1 text-muted-foreground">Nothing asked yet</li>}
            </ol>
        </div>
    );
}
