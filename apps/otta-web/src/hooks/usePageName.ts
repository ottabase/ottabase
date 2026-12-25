import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';

/** The list a page belongs to, when the navigation does not name it: the Categories of CrudHub. */
export interface PageParent {
    label: string;
    to: string;
}

export interface PageName {
    name: string | null;
    parent: PageParent | null;
}

const NOWHERE: PageName = { name: null, parent: null };
const pageNameAtom = atom<PageName>(NOWHERE);

/**
 * Names what a page is about, for the last step of the trail: the person, the organization, the kit. `parent` is one more
 * step before it, a link; it shows while the name is still on its way.
 */
export function usePageName(name: string | null | undefined, parent?: PageParent | null) {
    const setPage = useSetAtom(pageNameAtom);
    const label = parent?.label;
    const to = parent?.to;
    useEffect(() => {
        if (!name && !(label && to)) return;
        const page: PageName = { name: name || null, parent: label && to ? { label, to } : null };
        setPage(page);
        return () => setPage((current) => (current === page ? NOWHERE : current));
    }, [name, label, to, setPage]);
}

/** What the page on screen called itself, and under what; both null until it knows. */
export const usePageNameValue = () => useAtomValue(pageNameAtom);
