import { useCallback, useEffect, useRef, useState } from 'react';

/** Row ids to tint for a moment: the ones an action just touched. Hand `flashIds` to DataTable's `flashRowIds`. */
export function useFlashIds(duration = 2000) {
    const [flashIds, setIds] = useState<ReadonlySet<string>>(new Set());
    const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
    const flash = useCallback(
        (id: string) => {
            setIds((prev) => new Set(prev).add(id));
            clearTimeout(timers.current.get(id));
            timers.current.set(
                id,
                setTimeout(() => {
                    setIds((prev) => {
                        const next = new Set(prev);
                        next.delete(id);
                        return next;
                    });
                }, duration),
            );
        },
        [duration],
    );
    useEffect(() => {
        const running = timers.current;
        return () => running.forEach((timer) => clearTimeout(timer));
    }, []);
    return { flashIds, flash };
}
