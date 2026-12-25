import { isEditableTarget, parseShortcut } from '@ottabase/ui';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Spotlight } from './Spotlight';
import { SpotlightContext } from './context';
import type { SpotlightConfig, SpotlightResult, SpotlightSearch } from './types';

export interface SpotlightProviderProps extends SpotlightConfig {
    children: React.ReactNode;
}

/** What components added while they are on the page, by id. A newer one under the same id stays when an older one goes. */
function useRegistry<T>() {
    const [entries, setEntries] = useState<Record<string, T>>({});
    const add = useCallback((id: string, entry: T) => {
        setEntries((prev) => ({ ...prev, [id]: entry }));
        return () =>
            setEntries((prev) => {
                if (prev[id] !== entry) return prev;
                const { [id]: _removed, ...rest } = prev;
                return rest;
            });
    }, []);
    return [entries, add] as const;
}

export function SpotlightProvider({
    children,
    enabled = true,
    shortcuts = ['/'],
    onSearch,
    alsoSearch,
    renderResult,
    renderLoading,
    renderEmpty,
    renderError,
    placeholder,
    emptyMessage,
    loadingMessage,
    errorMessage,
    maxResults,
    searchDebounceMs,
    minQueryLength,
    onQueryChange,
    onResultSelect,
    onOpenChange,
    defaultResults,
}: SpotlightProviderProps) {
    const [open, setOpen] = useState(false);
    // However it was opened or closed (a key, the hook, a choice), the app hears of it once
    const reported = useRef(open);
    useEffect(() => {
        if (reported.current === open) return;
        reported.current = open;
        onOpenChange?.(open);
    }, [open, onOpenChange]);

    const [registered, register] = useRegistry<SpotlightResult[]>();
    const [registeredSources, registerSource] = useRegistry<SpotlightSearch>();
    const results = useMemo(
        () => [...(defaultResults ?? []), ...Object.values(registered).flat()],
        [defaultResults, registered],
    );
    const sources = useMemo(
        () => [...(alsoSearch ?? []), ...Object.values(registeredSources)],
        [alsoSearch, registeredSources],
    );

    const toggle = useCallback(() => {
        setOpen((prev) => !prev);
    }, []);

    // Keyboard shortcut handling
    useEffect(() => {
        if (!enabled) return;

        const handlers = shortcuts.map((shortcut) => ({
            shortcut,
            check: parseShortcut(shortcut),
            // Cmd+K from a search box is expected to work; a bare `/` there is a character.
            // Rich text is the exception (below): an editor has its own Cmd+K, for links.
            inFields: /\bmod\b/i.test(shortcut),
        }));

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.defaultPrevented) return;
            const typing = isEditableTarget(e.target);
            const richText = e.target instanceof HTMLElement && e.target.isContentEditable;

            for (const { check, inFields } of handlers) {
                if ((!typing || (inFields && !richText)) && check(e)) {
                    e.preventDefault();
                    toggle();
                    break;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [enabled, shortcuts, toggle]);

    const contextValue = React.useMemo(
        () => ({
            open,
            setOpen,
            toggle,
            register,
            registerSource,
        }),
        [open, toggle, register, registerSource],
    );

    return (
        <SpotlightContext.Provider value={contextValue}>
            {children}
            <Spotlight
                open={open}
                onOpenChange={setOpen}
                onSearch={onSearch}
                alsoSearch={sources}
                renderResult={renderResult}
                renderLoading={renderLoading}
                renderEmpty={renderEmpty}
                renderError={renderError}
                placeholder={placeholder}
                emptyMessage={emptyMessage}
                loadingMessage={loadingMessage}
                errorMessage={errorMessage}
                maxResults={maxResults}
                searchDebounceMs={searchDebounceMs}
                minQueryLength={minQueryLength}
                onQueryChange={onQueryChange}
                onResultSelect={onResultSelect}
                defaultResults={results}
            />
        </SpotlightContext.Provider>
    );
}
