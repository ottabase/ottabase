import { useEffect, useState, type RefObject } from 'react';

/** Words in what the author wrote: the canvas's text and the blocks as they will publish, without the editor's labels. */
export function countWords(canvas: ParentNode): number {
    let words = 0;
    for (const part of canvas.querySelectorAll('.ce-block__content')) {
        const text = [...part.querySelectorAll('[contenteditable="true"], .oe-block__preview')]
            .map((node) => node.textContent ?? '')
            .join(' ');
        words += text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
    }
    return words;
}

/** The count, kept true while the author writes. Null until the editor is ready. */
export function useWordCount(canvas: RefObject<HTMLElement | null>, ready: boolean): number | null {
    const [words, setWords] = useState<number | null>(null);
    useEffect(() => {
        const node = canvas.current;
        if (!ready || !node) return;
        let timer: number | undefined;
        const count = () => setWords(countWords(node));
        const later = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(count, 350);
        };
        count();
        const watch = new MutationObserver(later);
        watch.observe(node, { subtree: true, childList: true, characterData: true });
        return () => {
            window.clearTimeout(timer);
            watch.disconnect();
        };
    }, [canvas, ready]);
    return words;
}
