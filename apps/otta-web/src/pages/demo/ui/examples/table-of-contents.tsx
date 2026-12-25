import { ScrollArea, TableOfContents } from '@ottabase/ui';
import { useRef, useState } from 'react';

const PARTS = [
    ['toc-ink', 'Ink', 1, 'Mix a little more than you think you need. The second batch is never the same green.'],
    ['toc-paper', 'Paper', 1, 'Cotton takes a deep impression. Damp it the night before and stack it under a board.'],
    ['toc-grain', 'Grain', 2, 'Fold along it, not across it, or the fold will crack in a month.'],
    ['toc-press', 'Press', 1, 'Start light. Add packing one sheet at a time until your thumb can read the back.'],
    ['toc-clean', 'Clean up', 2, 'The rollers first. Dry ink is tomorrow’s problem and it is a large one.'],
] as const;

export default function TableOfContentsExample() {
    const [at, setAt] = useState<string>(PARTS[0][0]);
    const page = useRef<HTMLDivElement>(null);
    return (
        <div className="grid w-full max-w-2xl gap-8 sm:grid-cols-[10rem_minmax(0,1fr)]">
            {/* On a page of its own, give it the headings instead: selector="article h2" */}
            <TableOfContents
                title="On this page"
                activeId={at}
                onItemClick={setAt}
                items={PARTS.map(([id, label, depth]) => ({ id, label, depth }))}
            />
            <ScrollArea
                className="h-60 rounded-xl border"
                onScrollCapture={(event) => {
                    const top = (event.target as HTMLElement).getBoundingClientRect().top + 60;
                    const passed = [...(page.current?.querySelectorAll('h4') ?? [])].filter(
                        (heading) => heading.getBoundingClientRect().top <= top,
                    );
                    setAt(passed.at(-1)?.id ?? PARTS[0][0]);
                }}
            >
                <div ref={page} className="flex flex-col gap-6 p-5 pb-32">
                    {PARTS.map(([id, label, , line]) => (
                        <section key={id} className="flex flex-col gap-1.5">
                            <h4 id={id} className="text-base font-semibold tracking-[-0.02em]">
                                {label}
                            </h4>
                            <p className="text-sm leading-relaxed text-muted-foreground">{line}</p>
                        </section>
                    ))}
                </div>
            </ScrollArea>
        </div>
    );
}
