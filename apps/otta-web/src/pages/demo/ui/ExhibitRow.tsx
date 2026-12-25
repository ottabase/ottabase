import { Button, cn, Skeleton, Tag, useClipboard } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Check, Code2, Copy } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import type { Exhibit } from './catalog';
import type { ExampleProps } from './examples';
import { NamePointer } from './NamePointer';

const SOURCES = import.meta.glob<string>('./examples/*.tsx', { query: '?raw', import: 'default' });

let examples: Promise<Record<string, ComponentType<ExampleProps>>> | undefined;
/** All the examples, fetched once. */
export const loadExamples = () => (examples ??= import('./examples').then((module) => module.EXAMPLES));

/** One piece of the kit: its name on the left, the thing itself on the right, and its code one press away. */
export const ExhibitRow = memo(function ExhibitRow({
    exhibit,
    hidden,
    naming,
}: {
    exhibit: Exhibit;
    hidden: boolean;
    /** Name the parts under the pointer. */
    naming: boolean;
}) {
    const { id, name, line, sheet, rem } = exhibit;
    const row = useRef<HTMLElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const [Example, setExample] = useState<ComponentType<ExampleProps>>();
    const [written, setWritten] = useState<string>();
    const [source, setSource] = useState<string>();
    const [open, setOpen] = useState(false);
    const { copy, copied } = useClipboard();
    const code = written ?? source;

    // Mounted once, a screen before it is needed
    useEffect(() => {
        const element = row.current;
        if (!element || Example) return;
        let wanted = true;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                observer.disconnect();
                void loadExamples().then((all) => wanted && setExample(() => all[`./${id}.tsx`]));
            },
            { rootMargin: '700px 0px' },
        );
        observer.observe(element);
        return () => {
            wanted = false;
            observer.disconnect();
        };
    }, [id, Example]);

    const readSource = useCallback(async () => {
        if (written) return written;
        const text = (await SOURCES[`./examples/${id}.tsx`]?.()) ?? '';
        setSource(text.trimEnd());
        return text.trimEnd();
    }, [id, written]);

    return (
        <article
            ref={row}
            id={id}
            hidden={hidden}
            aria-labelledby={`${id}-name`}
            className="group/row grid scroll-mt-[4.5rem] gap-x-10 gap-y-5 border-t py-9 xl:scroll-mt-9 lg:grid-cols-[13rem_minmax(0,1fr)] [&[hidden]]:hidden"
        >
            <div className="flex flex-col items-start gap-3 self-start lg:sticky lg:top-[calc(var(--header-h)+8.25rem)] xl:top-[calc(var(--header-h)+5.5rem)]">
                <div className="flex flex-col gap-1.5">
                    <h3
                        id={`${id}-name`}
                        className="text-balance text-xl font-semibold leading-tight tracking-[-0.035em]"
                    >
                        {name}
                    </h3>
                    <p className="max-w-[46ch] text-pretty text-sm leading-relaxed text-muted-foreground">{line}</p>
                </div>
                <div className="-ml-3 flex flex-wrap items-center">
                    <Button
                        variant="ghost"
                        size="sm"
                        // Read ahead of the press: a browser lets a page write to the clipboard only while it is fresh
                        onPointerEnter={() => void readSource()}
                        onFocus={() => void readSource()}
                        onClick={async () => copy(await readSource())}
                    >
                        {copied ? <Check className="draw-in text-success-text" /> : <Copy className="draw-line" />}
                        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
                        <span className="sr-only">the code of {name}</span>
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        aria-expanded={open}
                        aria-controls={`${id}-code`}
                        onClick={() => {
                            setOpen(!open);
                            void readSource();
                        }}
                    >
                        <Code2 className="draw-line" />
                        {open ? 'Hide code' : 'Code'}
                    </Button>
                </div>
            </div>

            <div className="flex min-w-0 flex-col gap-3">
                <div
                    ref={stage}
                    data-stage=""
                    className={cn(
                        'relative flex min-w-0 flex-col items-center justify-center rounded-2xl border p-5 sm:p-10',
                        sheet ? 'overflow-clip' : 'bg-background',
                    )}
                    style={Example ? undefined : { minHeight: `${rem}rem` }}
                >
                    {Example ? <Example onCode={setWritten} /> : <Skeleton className="h-2.5 w-24" aria-hidden="true" />}
                    {naming && <NamePointer within={stage} tag />}
                </div>
                <div id={`${id}-code`} hidden={!open} className="flex flex-col gap-3">
                    {open && code !== undefined && (
                        <>
                            <CodeBlock code={code} language="tsx" maxHeight="28rem" />
                            {exhibit.inside && (
                                <p className="flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
                                    In the same family, for when you need them:
                                    {exhibit.inside.map((part) => (
                                        <Tag key={part} mono>
                                            {part}
                                        </Tag>
                                    ))}
                                </p>
                            )}
                        </>
                    )}
                </div>
            </div>
        </article>
    );
});
