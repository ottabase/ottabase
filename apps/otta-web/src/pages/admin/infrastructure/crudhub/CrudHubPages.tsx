/**
 * CrudHub: generic admin data screens at /admin/crudhub.
 *
 * Four route-driven pages (directory, list, record, create/edit) over the components in
 * `@ottabase/forms/react`; a record and its form bring their own page head. The server (`/api/admin/crudhub`) decides which models the caller may
 * open; these pages only render what it returns. Page and search live in the URL so a view can be
 * shared and Back works; page size, sort and columns are remembered per model in localStorage.
 */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { usePageName } from '@/hooks/usePageName';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import type { CrudHubModelDescriptor } from '@ottabase/ottaorm';
import {
    crudHubAbilities,
    CrudHubDetail,
    CrudHubDirectory,
    CrudHubForm,
    CrudHubList,
    crudHubPaths,
    fillRouteTokens,
    useCrudHubModels,
    type CrudHubListState,
    type CrudHubNavigate,
} from '@ottabase/forms/react';
import {
    Button,
    ConfirmDialog,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    Skeleton,
    SkeletonRows,
} from '@ottabase/ui';
import { Link, useBlocker, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Lock, Plus, SearchX, Table2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

const HUB = '/admin/crudhub';

function useHubNavigate(): CrudHubNavigate {
    const navigate = useNavigate();
    return useCallback(
        (path: string, options?: { replace?: boolean }) => {
            const url = new URL(path, window.location.origin);
            const search = Object.fromEntries(url.searchParams.entries());
            void navigate({ to: url.pathname, search, replace: options?.replace } as never);
        },
        [navigate],
    );
}

/** The current model's descriptor from the directory listing (one request serves every page). */
function useHubModel(entity: string | undefined) {
    const models = useCrudHubModels();
    const model = useMemo(() => models.data?.models.find((m) => m.entity === entity), [models.data, entity]);
    return {
        model,
        models: models.data?.models,
        loaded: Boolean(models.data),
        error: models.data ? null : models.error,
        retry: () => void models.refetch(),
        /** The list above a record, for the trail: the record may load long after its model. */
        above: { label: model?.displayNamePlural ?? '', to: crudHubPaths(entity ?? '').list },
    };
}

function Page({ children }: { children: ReactNode }) {
    return <div className="flex flex-col gap-8 pb-16">{children}</div>;
}

/** Before the model's descriptor is here, when it cannot be read, or when there is none for this person. */
function ModelMissing({ hub, entity }: { hub: ReturnType<typeof useHubModel>; entity: string }) {
    if (hub.error) {
        return <ApiErrorDisplay level={1} what="The model" error={hub.error} onRetry={hub.retry} />;
    }
    if (!hub.loaded) {
        return (
            <div aria-busy="true" className="flex flex-col gap-3">
                <span className="sr-only">Loading</span>
                <Skeleton className="h-8 w-56" />
                <Skeleton className="h-4 w-80 max-w-full" />
            </div>
        );
    }
    return (
        <Notice icon={<SearchX />} title="No such model here">
            <span className="font-mono text-foreground">{entity}</span> has not opted in to CrudHub, or your account may
            not open it.
        </Notice>
    );
}

function Notice({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
    return (
        <Empty>
            <EmptyIcon>{icon}</EmptyIcon>
            <EmptyTitle level={1}>{title}</EmptyTitle>
            <EmptyDescription>{children}</EmptyDescription>
            <EmptyContent>
                <Button variant="outline" asChild>
                    <Link to={HUB}>See every model</Link>
                </Button>
            </EmptyContent>
        </Empty>
    );
}

/**
 * May the caller write to this model at all? `readOnly` is applied by the components (it blocks
 * generic create/edit/delete but not declared actions or a custom edit page). The server is the
 * boundary; this only decides what to render.
 */
function useCanWrite(model: CrudHubModelDescriptor | undefined): boolean {
    const { user } = useSession();
    if (!model) return false;
    // Org-scoped models are writable by any admin the server let in; system ones by platform admins.
    return model.scope === 'org' ? true : isPlatformAdmin(user);
}

// ─── /admin/crudhub ──────────────────────────────────────────────────────────

export function CrudHubDirectoryPage() {
    const models = useCrudHubModels();
    const onNavigate = useHubNavigate();
    const navigate = useNavigate();
    // The words are in the address, so Back from a record comes back to what was found
    const { q } = useSearch({ strict: false }) as { q?: unknown };
    const onQueryChange = useCallback(
        (words: string) => void navigate({ to: '.', search: words ? { q: words } : {}, replace: true } as never),
        [navigate],
    );
    return (
        <Page>
            <PageHeader
                title="CrudHub"
                description="What changed last in every kind of record, and one search over all of them."
                actions={
                    <Button variant="outline" asChild>
                        <Link to="/admin/infrastructure/database">
                            <Table2 className="draw-line" />
                            Browse the tables
                        </Link>
                    </Button>
                }
            />
            {models.isPending ? (
                <div className="flex flex-col gap-4">
                    <Skeleton className="h-9 w-full sm:w-72" />
                    <SkeletonRows label="Loading the models" rows={7} />
                </div>
            ) : models.isError ? (
                <ApiErrorDisplay what="The models" error={models.error} onRetry={() => void models.refetch()} />
            ) : (
                <CrudHubDirectory
                    models={models.data.models}
                    onNavigate={onNavigate}
                    initialQuery={q === undefined ? '' : String(q)}
                    onQueryChange={onQueryChange}
                />
            )}
        </Page>
    );
}

// ─── /admin/crudhub/$model ───────────────────────────────────────────────────

export interface CrudHubListSearch {
    page: number;
    q: string;
    sort?: string;
    dir?: 'asc' | 'desc';
    perPage?: number;
}

export function parseCrudHubListSearch(search: Record<string, unknown>): CrudHubListSearch {
    const perPage = Number(search.perPage);
    const dir = search.dir === 'desc' ? 'desc' : search.dir === 'asc' ? 'asc' : undefined;
    return {
        page: Math.max(1, Number(search.page) || 1),
        q: typeof search.q === 'string' ? search.q : '',
        sort: typeof search.sort === 'string' && search.sort ? search.sort : undefined,
        dir: typeof search.sort === 'string' && search.sort ? dir : undefined,
        perPage: Number.isInteger(perPage) && perPage > 0 ? Math.min(perPage, 100) : undefined,
    };
}

export function CrudHubListPage() {
    const { model: entity } = useParams({ strict: false }) as { model: string };
    const search = useSearch({ strict: false }) as CrudHubListSearch;
    const navigate = useNavigate();
    const onNavigate = useHubNavigate();
    const hub = useHubModel(entity);
    const { model } = hub;
    const canWrite = useCanWrite(model);
    usePageName(model?.displayNamePlural);

    const state = useMemo<CrudHubListState>(
        () => ({
            page: search.page ?? 1,
            search: search.q ?? '',
            perPage: search.perPage,
            sort: search.sort ? { column: search.sort, direction: search.dir ?? 'asc' } : undefined,
        }),
        [search.page, search.q, search.perPage, search.sort, search.dir],
    );

    const onStateChange = useCallback(
        (patch: Partial<CrudHubListState>) => {
            const next = { ...state, ...patch };
            // Only non-default values go in the URL so a clean list has a clean address.
            const params: Record<string, unknown> = {};
            if (next.page > 1) params.page = next.page;
            if (next.search) params.q = next.search;
            if (next.perPage && next.perPage !== 10) params.perPage = next.perPage;
            if (next.sort) {
                params.sort = next.sort.column;
                params.dir = next.sort.direction;
            } else if (next.sort === null) {
                // An explicit "no sort" must survive in the URL, or the remembered sort returns.
                params.sort = '';
            }
            void navigate({ to: '.', search: params, replace: patch.search !== undefined } as never);
        },
        [navigate, state],
    );

    if (!model) {
        return (
            <Page>
                <ModelMissing hub={hub} entity={entity} />
            </Page>
        );
    }
    return (
        <Page>
            <PageHeader
                title={model.displayNamePlural}
                description={
                    model.readOnly && !model.routes?.edit
                        ? `${model.description ?? ''} You can look, but not change them here.`.trim()
                        : model.description
                }
                actions={
                    <>
                        <Button variant="outline" asChild>
                            <Link
                                to="/admin/infrastructure/database"
                                search={{ table: model.tableName, page: 1, perPage: 25 }}
                            >
                                <Table2 className="draw-line" />
                                Open as a table
                            </Link>
                        </Button>
                        {crudHubAbilities(model, canWrite).create && (
                            <Button
                                className="max-md:order-first"
                                onClick={() => onNavigate(crudHubPaths(model.entity).create)}
                            >
                                <Plus className="draw-line" />
                                New {model.displayName.toLowerCase()}
                            </Button>
                        )}
                    </>
                }
            />
            <CrudHubList
                key={model.entity}
                model={model}
                state={state}
                onStateChange={onStateChange}
                onNavigate={onNavigate}
                canWrite={canWrite}
                newButton={false}
            />
        </Page>
    );
}

// ─── /admin/crudhub/$model/$id ───────────────────────────────────────────────

export function CrudHubDetailPage() {
    const { model: entity, id } = useParams({ strict: false }) as { model: string; id: string };
    const onNavigate = useHubNavigate();
    const hub = useHubModel(entity);
    const { model, models } = hub;
    const canWrite = useCanWrite(model);
    const [name, setName] = useState<string | null>(null);
    usePageName(name, model ? hub.above : null);
    return (
        <Page>
            {model ? (
                <CrudHubDetail
                    model={model}
                    id={id}
                    onNavigate={onNavigate}
                    canWrite={canWrite}
                    models={models}
                    onName={setName}
                />
            ) : (
                <ModelMissing hub={hub} entity={entity} />
            )}
        </Page>
    );
}

// ─── /admin/crudhub/$model/new and /$id/edit ─────────────────────────────────

/**
 * Asks before leaving a dirty form by any route: links, the sidebar, Back, reload. Reads a ref so
 * the form can report clean right before its own post-create navigation.
 */
function useLeaveGuard() {
    const dirtyRef = useRef(false);
    const blocker = useBlocker({
        shouldBlockFn: () => dirtyRef.current,
        enableBeforeUnload: () => dirtyRef.current,
        withResolver: true,
    });
    const dialog = (
        <ConfirmDialog
            open={blocker.status === 'blocked'}
            onOpenChange={(open) => !open && blocker.reset?.()}
            tone="unsaved-changes"
            onConfirm={() => blocker.proceed?.()}
        />
    );
    return { onDirtyChange: (dirty: boolean) => (dirtyRef.current = dirty), dialog };
}

export function CrudHubFormPage() {
    const { model: entity, id } = useParams({ strict: false }) as { model: string; id?: string };
    const onNavigate = useHubNavigate();
    const hub = useHubModel(entity);
    const { model } = hub;
    const canWrite = useCanWrite(model);
    const guard = useLeaveGuard();
    const [name, setName] = useState<string | null>(null);
    usePageName(name, model ? hub.above : null);

    // A model with its own editor never edits through the generic form: go there instead.
    const customEdit =
        model?.routes?.edit && id ? fillRouteTokens(model.routes.edit, { id, [model.primaryKey]: id }) : null;
    useEffect(() => {
        if (customEdit) onNavigate(customEdit, { replace: true });
    }, [customEdit, onNavigate]);

    return (
        <Page>
            {guard.dialog}
            {!model ? (
                <ModelMissing hub={hub} entity={entity} />
            ) : customEdit ? null : canWrite && !model.readOnly ? (
                <CrudHubForm
                    model={model}
                    id={id}
                    onNavigate={onNavigate}
                    onDirtyChange={guard.onDirtyChange}
                    onName={setName}
                />
            ) : (
                <Notice icon={<Lock />} title={`${model.displayNamePlural} are read only here`}>
                    They have a page of their own, or nobody should change them by hand.
                </Notice>
            )}
        </Page>
    );
}
