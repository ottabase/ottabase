/**
 * The grip of a row that can be dragged. Dragging needs a mouse, so the same grip moves the row from the keyboard (up
 * and down) and, pressed, offers the two steps as buttons for a finger.
 */
import { Button, cn, Popover, PopoverContent, PopoverTrigger } from '@ottabase/ui';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

export interface MoveHandleProps {
    /** What moves, for screen readers: "Travel", "part 2". */
    label: string;
    first: boolean;
    last: boolean;
    onStep: (by: -1 | 1) => void;
    className?: string;
}

export function MoveHandle({ label, first, last, onStep, className }: MoveHandleProps) {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    disabled={first && last}
                    aria-label={`Move ${label}. Press up or down.`}
                    title="Drag to move"
                    onKeyDown={(event) => {
                        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                        event.preventDefault();
                        if (event.key === 'ArrowUp' ? !first : !last) onStep(event.key === 'ArrowUp' ? -1 : 1);
                    }}
                    className={cn(
                        'grid size-7 shrink-0 cursor-grab place-items-center rounded-sm text-faint-foreground transition-colors duration-fast ease-theme hover:text-foreground active:cursor-grabbing disabled:invisible [@media(hover:none)]:size-9',
                        className,
                    )}
                >
                    <GripVertical className="size-4" />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="flex w-auto gap-1 p-1">
                <Button variant="ghost" size="sm" disabled={first} onClick={() => onStep(-1)}>
                    <ArrowUp className="draw-line" />
                    Up
                </Button>
                <Button variant="ghost" size="sm" disabled={last} onClick={() => onStep(1)}>
                    <ArrowDown className="draw-line" />
                    Down
                </Button>
            </PopoverContent>
        </Popover>
    );
}
