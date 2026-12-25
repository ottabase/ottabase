import { ShowMore } from '@ottabase/ui';

export default function ShowMoreExample() {
    return (
        <div className="grid w-full max-w-2xl items-start gap-10 sm:grid-cols-2">
            <ShowMore maxHeight={96} showLabel="Read the whole note" hideLabel="Fold it again">
                <p className="text-sm leading-relaxed">
                    Letterpress began as a way to put words on paper quickly. The type was meant to kiss the sheet and
                    leave no mark. A century later the mark is what people pay for. We run the press a little harder
                    than its makers would like, on cotton soft enough to take it, and check every tenth sheet with a
                    thumb. If the fold cracks, the paper was cold. Bring it in and we will print it again.
                </p>
            </ShowMore>
            <ShowMore maxHeight={96}>
                <p className="text-sm leading-relaxed">A short note has no button, because nothing is hidden.</p>
            </ShowMore>
        </div>
    );
}
