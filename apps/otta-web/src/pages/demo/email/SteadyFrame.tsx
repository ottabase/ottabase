import { useElementSize } from '@ottabase/ui';
import { useEffect, useRef, useState } from 'react';

/**
 * A mail in a sealed frame that can change while somebody types. The new version loads behind the one on show and takes
 * its place when it is ready, so a keystroke never flashes white.
 *
 * The mail is laid out at `width`, whatever room there is: a mail answers to the width of its frame, so a frame squeezed
 * into a column would show the phone's version to somebody who asked for the computer's. What does not fit is drawn
 * smaller.
 */
export function SteadyFrame({ html, title, width }: { html: string; title: string; width: number }) {
    const room = useElementSize();
    const [pages, setPages] = useState<[string, string]>([html, '']);
    const [front, setFront] = useState<0 | 1>(0);
    const waiting = useRef<0 | 1 | null>(null);
    const shown = useRef(html);

    useEffect(() => {
        if (html === shown.current) return;
        shown.current = html;
        // Always written to the back; a newer version overwrites one that is still loading
        const back = front === 0 ? 1 : 0;
        waiting.current = back;
        setPages((both) => (back === 0 ? [html, both[1]] : [both[0], html]));
    }, [html, front]);

    const scale = room.width > 0 ? Math.min(1, room.width / width) : 1;

    return (
        <div ref={room.ref} className="relative size-full overflow-hidden">
            {pages.map((page, index) => (
                <iframe
                    key={index}
                    title={title}
                    // No scripts, no forms, no way out: it is somebody's HTML
                    sandbox=""
                    srcDoc={page}
                    aria-hidden={index !== front || undefined}
                    tabIndex={index === front ? 0 : -1}
                    onLoad={() => {
                        if (waiting.current !== index) return;
                        waiting.current = null;
                        setFront(index as 0 | 1);
                    }}
                    className="absolute left-0 top-0 max-w-none origin-top-left"
                    style={{
                        visibility: index === front ? 'visible' : 'hidden',
                        width: scale < 1 ? width : '100%',
                        height: `${100 / scale}%`,
                        transform: scale < 1 ? `scale(${scale})` : undefined,
                    }}
                />
            ))}
        </div>
    );
}
