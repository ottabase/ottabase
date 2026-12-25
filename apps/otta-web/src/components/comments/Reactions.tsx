/**
 * The reactions under a comment: a chip for each one in use, and a small tray to add another. Pressing one answers at
 * once (the face jumps, the number rolls); if the server refuses, it goes back and says so.
 */
import { DEFAULT_REACTIONS, type DefaultReaction } from '@ottabase/comments/types';
import { Button, Popover, PopoverContent, PopoverTrigger, RollingNumber, cn } from '@ottabase/ui';
import type { CommentType } from '@/hooks/commentHooks';
import { SmilePlus } from 'lucide-react';
import { useState } from 'react';
import { whoReacted } from './thread';

/** What each one is called, for a screen reader and the tooltip. */
const NAMES: Record<DefaultReaction, string> = {
    '👍': 'Thumbs up',
    '👎': 'Thumbs down',
    '❤️': 'Heart',
    '😂': 'Laughing',
    '😮': 'Surprised',
    '😢': 'Sad',
};

const JUMP: Keyframe[] = [
    { transform: 'none' },
    { transform: 'translateY(-5px) scale(1.35) rotate(-8deg)', offset: 0.35 },
    { transform: 'translateY(0) scale(0.92)', offset: 0.7 },
    { transform: 'none' },
];

function jump(from: HTMLElement) {
    const face = from.querySelector<HTMLElement>('[data-face]');
    if (!face?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    face.animate(JUMP, { duration: 420, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
}

export interface ReactionsProps {
    reactions: CommentType['reactions'];
    /** Null for a signed-out reader: they see the counts, and reacting needs an account. */
    viewerId: string | null;
    /** Names the conversation knows, by person. */
    names: Map<string, string>;
    onReact: (emoji: DefaultReaction) => void;
}

export function Reactions({ reactions, viewerId, names, onReact }: ReactionsProps) {
    const [trayOpen, setTrayOpen] = useState(false);
    const used = DEFAULT_REACTIONS.filter((emoji) => (reactions?.[emoji]?.length ?? 0) > 0);
    if (!viewerId && used.length === 0) return null;

    return (
        <>
            {used.map((emoji) => {
                const people = reactions?.[emoji] ?? [];
                const mine = Boolean(viewerId && people.includes(viewerId));
                const who = whoReacted(people, names, viewerId);
                const chip =
                    'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tabular-nums';
                if (!viewerId) {
                    return (
                        <span
                            key={emoji}
                            title={`${NAMES[emoji]}: ${who}`}
                            className={cn(chip, 'text-muted-foreground')}
                        >
                            <span aria-hidden="true">{emoji}</span>
                            <span className="sr-only">{NAMES[emoji]}: </span>
                            {people.length}
                        </span>
                    );
                }
                return (
                    <button
                        key={emoji}
                        type="button"
                        aria-pressed={mine}
                        aria-label={`${NAMES[emoji]}, ${people.length}`}
                        title={who}
                        onClick={(event) => {
                            jump(event.currentTarget);
                            onReact(emoji);
                        }}
                        className={cn(
                            chip,
                            'text-muted-foreground transition duration-fast ease-theme hover:border-input hover:text-foreground active:scale-95 aria-pressed:border-accent-line aria-pressed:bg-accent aria-pressed:text-accent-foreground',
                        )}
                    >
                        <span data-face aria-hidden="true" className="inline-block text-sm leading-none">
                            {emoji}
                        </span>
                        <RollingNumber value={people.length} />
                    </button>
                );
            })}
            {viewerId && (
                <Popover open={trayOpen} onOpenChange={setTrayOpen}>
                    <PopoverTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Add a reaction"
                            title="Add a reaction"
                            className="text-muted-foreground"
                        >
                            <SmilePlus className="draw-line" />
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" side="top" className="flex w-auto gap-0.5 rounded-full p-1">
                        {DEFAULT_REACTIONS.map((emoji) => (
                            <button
                                key={emoji}
                                type="button"
                                aria-label={NAMES[emoji]}
                                title={NAMES[emoji]}
                                aria-pressed={Boolean(viewerId && reactions?.[emoji]?.includes(viewerId))}
                                onClick={() => {
                                    onReact(emoji);
                                    setTrayOpen(false);
                                }}
                                className="group/face flex size-10 items-center justify-center rounded-full transition duration-fast ease-theme hover:bg-muted aria-pressed:bg-accent sm:size-9"
                            >
                                <span
                                    aria-hidden="true"
                                    className="text-lg leading-none transition duration-normal ease-theme group-hover/face:-translate-y-0.5 group-hover/face:scale-125 motion-reduce:transform-none"
                                >
                                    {emoji}
                                </span>
                            </button>
                        ))}
                    </PopoverContent>
                </Popover>
            )}
        </>
    );
}
