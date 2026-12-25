// ---------------------------------------------------------------------------
// Ottamenu – the few icons the renderers need, drawn as strokes like the kit's, so `draw-line` works on them
// ---------------------------------------------------------------------------

function Stroke({ d, className = '' }: { d: string; className?: string }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`shrink-0 ${className}`}
        >
            <path d={d} />
        </svg>
    );
}

export const ChevronDown = ({ className }: { className?: string }) => <Stroke d="m6 9 6 6 6-6" className={className} />;
export const ChevronRight = ({ className }: { className?: string }) => (
    <Stroke d="m9 18 6-6-6-6" className={className} />
);
export const ChevronLeft = ({ className }: { className?: string }) => (
    <Stroke d="m15 18-6-6 6-6" className={className} />
);

/** On an item that opens in a new tab. Said out loud too: the picture alone is not enough. */
export function NewTab() {
    return (
        <>
            <Stroke
                d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
                className="size-3 opacity-70"
            />
            <span className="sr-only"> (new tab)</span>
        </>
    );
}
