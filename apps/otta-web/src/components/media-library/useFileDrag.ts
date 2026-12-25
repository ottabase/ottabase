import { useEffect, useRef, useState, type RefObject } from 'react';

/** Browsers may let 350 ms pass between two `dragover` events of a file that is being held still. */
const LINGER_MS = 600;

const holdsFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

/**
 * Whether files from outside the page are being held over the window, and how many. Links and text dragged inside the
 * page do not count, so nothing wakes for them.
 */
export function useFileDrag(enabled = true): number {
    const [count, setCount] = useState(0);
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => {
        if (!enabled) return;
        // dragover keeps firing while a file is held over the window and simply stops when it leaves it
        const onDrag = (event: DragEvent) => {
            if (!holdsFiles(event)) return;
            const held = [...(event.dataTransfer?.items ?? [])].filter((item) => item.kind === 'file').length;
            setCount(Math.max(1, held));
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCount(0), LINGER_MS);
        };
        const done = () => {
            window.clearTimeout(timer.current);
            setCount(0);
        };
        window.addEventListener('dragover', onDrag, true);
        window.addEventListener('drop', done, true);
        return () => {
            window.removeEventListener('dragover', onDrag, true);
            window.removeEventListener('drop', done, true);
            window.clearTimeout(timer.current);
        };
    }, [enabled]);

    return enabled ? count : 0;
}

/**
 * Takes files dropped anywhere on the page. With `within`, only those dropped inside that element's dialog are taken;
 * one that lands beside it is let go, since a browser left to itself would leave the page to open the file.
 */
export function useFileDrop(
    onFiles: (files: File[]) => void,
    enabled: boolean,
    within?: RefObject<HTMLElement | null>,
) {
    const handler = useRef(onFiles);
    handler.current = onFiles;

    useEffect(() => {
        if (!enabled) return;
        const over = (event: DragEvent) => {
            if (holdsFiles(event)) event.preventDefault();
        };
        const dropped = (event: DragEvent) => {
            // Something under the pointer has taken it already: the editor, a drop zone of its own
            if (!holdsFiles(event) || event.defaultPrevented) return;
            event.preventDefault();
            const room = within?.current?.closest('[role="dialog"]') ?? within?.current;
            if (within && !(event.target instanceof Node && room?.contains(event.target))) return;
            handler.current([...(event.dataTransfer?.files ?? [])]);
        };
        window.addEventListener('dragover', over);
        window.addEventListener('drop', dropped);
        return () => {
            window.removeEventListener('dragover', over);
            window.removeEventListener('drop', dropped);
        };
    }, [enabled, within]);
}
