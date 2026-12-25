import { SearchField } from '@ottabase/ui';
import { useEffect, useRef } from 'react';

/** Type a table's name; Enter opens the one it most likely is. */
export function TableFinder({
    query,
    onQueryChange,
    match,
    onOpen,
    autoFocus,
    className,
}: {
    query: string;
    onQueryChange: (query: string) => void;
    match: string | undefined;
    onOpen: (table: string) => void;
    autoFocus?: boolean;
    className?: string;
}) {
    const form = useRef<HTMLFormElement>(null);
    useEffect(() => {
        if (autoFocus) form.current?.querySelector('input')?.focus({ preventScroll: true });
    }, [autoFocus]);

    return (
        <form
            ref={form}
            role="search"
            autoComplete="off"
            className={className}
            onSubmit={(event) => {
                event.preventDefault();
                if (match) onOpen(match);
            }}
        >
            <SearchField label="Find a table" value={query} onChange={onQueryChange} className="sm:w-full" />
        </form>
    );
}
