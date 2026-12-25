import {
    Field,
    FieldLabel,
    mergeRefs,
    Switch,
    useElementSize,
    useMediaQuery,
    useMergedRef,
    usePageBleed,
    useReducedMotion,
    useScrollSpy,
} from '@ottabase/ui';
import { useRef, useState } from 'react';

/** The app's page has room around it. A tool that needs all of it takes that room back. */
function EdgeToEdge() {
    const tool = useRef<HTMLDivElement>(null);
    const [bleed, setBleed] = useState(true);
    usePageBleed(tool, bleed);
    return (
        <>
            <div data-slot="section-sheet" className="h-32 overflow-hidden rounded-xl border bg-card shadow-xs">
                <div className="flex h-full flex-col p-5">
                    <div ref={tool} className="grid flex-1 place-items-center bg-primary/12 text-sm">
                        A map, an editor, a grid
                    </div>
                </div>
            </div>
            <Field orientation="horizontal" className="w-fit">
                <Switch id="bleed" checked={bleed} onCheckedChange={setBleed} />
                <FieldLabel htmlFor="bleed" className="font-normal">
                    <span className="font-mono text-[0.8125rem]">usePageBleed</span> to the edges of the page
                </FieldLabel>
            </Field>
        </>
    );
}

export default function SizeExample() {
    const { ref: measure, width, height } = useElementSize();
    const box = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLDListElement>(null);
    // Two refs on one element: ours, and the one that measures
    const both = useMergedRef(box, measure);
    const wide = useMediaQuery('(min-width: 1024px)');
    const calm = useReducedMotion();
    const [part] = useScrollSpy('[data-kit-group]', { offset: 160 });

    return (
        <div className="grid w-full max-w-2xl items-center gap-8 sm:grid-cols-[15rem_minmax(0,1fr)]">
            <div
                ref={both}
                className="flex h-32 max-w-full resize items-end overflow-auto rounded-xl border bg-card p-4 shadow-xs"
            >
                <span className="font-mono text-lg tabular-nums">
                    {Math.round(width)} × {Math.round(height)}
                </span>
            </div>
            <dl
                ref={mergeRefs(list)}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-6 gap-y-3.5 text-sm [&_dd]:text-muted-foreground [&_dt]:font-mono [&_dt]:text-[0.8125rem]"
            >
                <dt>useElementSize</dt>
                <dd>drag the corner of the box</dd>
                <dt>useMediaQuery</dt>
                <dd>{wide ? 'a wide window' : 'a narrow window'}</dd>
                <dt>useReducedMotion</dt>
                <dd>{calm ? 'asked to keep still' : 'free to move'}</dd>
                <dt>useScrollSpy</dt>
                <dd>you are reading “{part ?? 'the top'}”</dd>
                <dt>useMergedRef</dt>
                <dd>two refs on the box</dd>
            </dl>
            <EdgeToEdge />
        </div>
    );
}
