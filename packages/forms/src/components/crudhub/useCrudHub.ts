// ============================================================
// @ottabase/forms - CrudHub data hooks and helpers
// ============================================================

import type { CrudHubModelDescriptor } from '@ottabase/ottaorm';
import { getStableQuerySignal } from '@ottabase/ottaorm/client';
import { getStorageValue, setStorageValue } from '@ottabase/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useFormRequest } from '../../hooks/useFormRequest';
import type { ModelConfig } from '../../types';
import { defineModelConfig } from '../../utils/modelConfig';

export const CRUDHUB_API = '/api/admin/crudhub';
export const CRUDHUB_PATH = '/admin/crudhub';

export type CrudHubNavigate = (path: string, options?: { replace?: boolean }) => void;

/** Paths of the hub pages for one model. */
export function crudHubPaths(entity: string, basePath = CRUDHUB_PATH) {
    const root = `${basePath}/${encodeURIComponent(entity)}`;
    return {
        list: root,
        create: `${root}/new`,
        view: (id: string | number) => `${root}/${encodeURIComponent(String(id))}`,
        edit: (id: string | number) => `${root}/${encodeURIComponent(String(id))}/edit`,
    };
}

/** Fill `:field` tokens of a custom model route from a row; null when a token has no value. */
export function fillRouteTokens(template: string, row: Record<string, unknown>): string | null {
    let missing = false;
    const path = template.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_, field: string) => {
        const value = row[field];
        if (value === null || value === undefined || value === '') {
            missing = true;
            return '';
        }
        return encodeURIComponent(String(value));
    });
    return missing ? null : path;
}

/** The directory listing: every model the caller may open. */
export function useCrudHubModels(apiBasePath = CRUDHUB_API) {
    const request = useFormRequest();
    return useQuery<{ models: CrudHubModelDescriptor[]; total: number }>({
        queryKey: ['crudhub', 'models'],
        queryFn: async (context) => request(apiBasePath, { signal: await getStableQuerySignal(context) }),
        staleTime: 60_000,
        meta: { errorPresentation: 'local' },
    });
}

/** One model's descriptor (served from the directory cache when present). */
export function useCrudHubModel(entity: string, apiBasePath = CRUDHUB_API) {
    const request = useFormRequest();
    return useQuery<CrudHubModelDescriptor>({
        queryKey: ['crudhub', 'model', entity],
        queryFn: async (context) =>
            request(`${apiBasePath}/${encodeURIComponent(entity)}/_meta`, {
                signal: await getStableQuerySignal(context),
            }),
        staleTime: 60_000,
    });
}

/** A record named, not read. */
export interface CrudHubGlance {
    id: string;
    title: string | null;
    /** When it last changed. */
    at: string | number | null;
    /** Whose it is: the author, the uploader, a guest. Not who changed it. */
    by: string | null;
    /** Who changed it last, for a model that keeps that. */
    changedBy: string | null;
}

export interface CrudHubRecent {
    /** `total` is null when that model could not be read; `last` when it has no record, or no time to go by. */
    models: { entity: string; total: number | null; last: CrudHubGlance | null }[];
}

export interface CrudHubFound {
    results: { entity: string; records: CrudHubGlance[]; more: boolean }[];
    /** Models that could not be searched just now. */
    failed: string[];
}

/** How many rows each model has, and the last one changed: one request for all of them, asked anew on every visit. */
export function useCrudHubRecent(apiBasePath = CRUDHUB_API, enabled = true) {
    const request = useFormRequest();
    return useQuery<CrudHubRecent>({
        queryKey: ['crudhub', 'recent'],
        queryFn: async (context) => request(`${apiBasePath}/_recent`, { signal: await getStableQuerySignal(context) }),
        enabled,
        refetchOnMount: 'always',
        meta: { errorPresentation: 'inline' },
    });
}

/** The fewest letters the server searches every model for. */
export const CRUDHUB_MIN_SEARCH = 2;

/** Records of any model that hold the words. The answer to the words before stays until the new one is here. */
export function useCrudHubSearch(words: string, apiBasePath = CRUDHUB_API) {
    const request = useFormRequest();
    return useQuery<CrudHubFound>({
        queryKey: ['crudhub', 'search', words],
        queryFn: async (context) =>
            request(`${apiBasePath}/_search?q=${encodeURIComponent(words)}`, {
                signal: await getStableQuerySignal(context),
            }),
        enabled: words.length >= CRUDHUB_MIN_SEARCH,
        placeholderData: keepPreviousData,
        staleTime: 15_000,
        meta: { errorPresentation: 'inline' },
    });
}

/** Turn a server descriptor into the ModelConfig the forms components render from. */
export function crudHubModelConfig(model: CrudHubModelDescriptor, apiBasePath = CRUDHUB_API): ModelConfig {
    return defineModelConfig({
        entity: model.entity,
        primaryKey: model.primaryKey,
        fields: model.fields,
        defaults: model.defaults,
        displayName: model.displayName,
        displayNamePlural: model.displayNamePlural,
        defaultSort: model.defaultSort,
        defaultSortDirection: model.defaultSortDirection,
        apiPath: `${apiBasePath}/${encodeURIComponent(model.entity)}`,
    });
}

export function useCrudHubModelConfig(model: CrudHubModelDescriptor | undefined, apiBasePath = CRUDHUB_API) {
    return useMemo(() => (model ? crudHubModelConfig(model, apiBasePath) : null), [model, apiBasePath]);
}

/** The value of a row's title field, falling back to its id. */
export function rowTitle(model: CrudHubModelDescriptor, row: Record<string, unknown>): string {
    const title = model.titleField ? row[model.titleField] : undefined;
    if (title !== null && title !== undefined && title !== '') return String(title);
    return String(row[model.primaryKey] ?? '');
}

const STORAGE_PREFIX = 'ottabase.crudhub.';

export interface RememberedListState {
    perPage?: number;
    sort?: { column: string; direction: 'asc' | 'desc' } | null;
    columns?: Record<string, boolean>;
    compact?: boolean;
}

/** Per-model list preferences in localStorage; blocked storage or a corrupt value reads as no preferences. */
export function readRemembered(entity: string): RememberedListState {
    const value = getStorageValue<unknown>(STORAGE_PREFIX + entity, {});
    return value && typeof value === 'object' ? (value as RememberedListState) : {};
}

export function writeRemembered(entity: string, patch: RememberedListState): void {
    setStorageValue(STORAGE_PREFIX + entity, { ...readRemembered(entity), ...patch });
}
