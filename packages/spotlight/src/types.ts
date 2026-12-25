import { ReactNode } from 'react';

export interface SpotlightResult {
    id: string;
    label: string;
    description?: string;
    icon?: ReactNode;
    keywords?: string[];
    /** Heading this entry sits under. Entries of one group are listed together. */
    group?: string;
    /** Listed before anything is typed. When no entry is marked, all of them are. */
    suggested?: boolean;
    /** Offered when nothing was found: a page to look on instead. */
    fallback?: boolean;
    /** A key or a short word at the end of the row (a shortcut, "Pro"). */
    hint?: ReactNode;
    onSelect?: () => void;
    [key: string]: unknown;
}

/** Finds entries for the typed words somewhere else. `signal` stops when newer typing takes its place. */
export type SpotlightSearch = (query: string, signal?: AbortSignal) => Promise<SpotlightResult[]> | SpotlightResult[];

export interface SpotlightConfig {
    enabled?: boolean;
    shortcuts?: string[];
    placeholder?: string;
    /** Said when nothing was found. A function gets the typed words. */
    emptyMessage?: string | ((query: string) => string);
    loadingMessage?: string;
    errorMessage?: string;
    /** Searches somewhere else instead of the entries here. */
    onSearch?: SpotlightSearch;
    /** Searches somewhere else as well: its answers are added under the entries here when they arrive. */
    alsoSearch?: SpotlightSearch[];
    renderResult?: (result: SpotlightResult, index: number, isSelected: boolean) => ReactNode;
    renderLoading?: () => ReactNode;
    renderEmpty?: (query: string) => ReactNode;
    renderError?: (error: Error) => ReactNode;
    maxResults?: number;
    searchDebounceMs?: number;
    minQueryLength?: number;
    onQueryChange?: (query: string) => void;
    onResultSelect?: (result: SpotlightResult) => void;
    onOpenChange?: (open: boolean) => void;
    defaultResults?: SpotlightResult[];
}

export interface SpotlightContextValue {
    open: boolean;
    setOpen: (open: boolean) => void;
    toggle: () => void;
    /** Add entries under an id; returns the function that removes them. Use `useSpotlightResults`. */
    register?: (id: string, results: SpotlightResult[]) => () => void;
    /** Add a search under an id; returns the function that removes it. Use `useSpotlightSource`. */
    registerSource?: (id: string, search: SpotlightSearch) => () => void;
}

export interface SpotlightProps extends SpotlightConfig {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    className?: string;
    overlayClassName?: string;
}
