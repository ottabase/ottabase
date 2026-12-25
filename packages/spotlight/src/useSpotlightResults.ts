import { useContext, useEffect } from 'react';
import { SpotlightContext } from './context';
import type { SpotlightResult, SpotlightSearch } from './types';

/**
 * Add entries to the app's palette while the calling component is mounted. The provider usually sits outside the
 * router, so this is how a component that can navigate supplies the pages; a feature can add its own under another id.
 * Memoize `results`: a new array registers again.
 */
export function useSpotlightResults(id: string, results: SpotlightResult[]): void {
    const register = useContext(SpotlightContext)?.register;
    useEffect(() => register?.(id, results), [register, id, results]);
}

/**
 * Search somewhere else too, while the calling component is mounted: a server, a file loaded on demand. What it finds is
 * added under the entries that are already there. Memoize `search`: a new function registers again.
 */
export function useSpotlightSource(id: string, search: SpotlightSearch): void {
    const registerSource = useContext(SpotlightContext)?.registerSource;
    useEffect(() => registerSource?.(id, search), [registerSource, id, search]);
}
