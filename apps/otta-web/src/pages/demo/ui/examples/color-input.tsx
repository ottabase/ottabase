import { ColorInput, Field, FieldLabel } from '@ottabase/ui';
import { useState } from 'react';

const INKS = ['#0c7951', '#8f2f22', '#1a4f9c', '#7a5510', '#87286f', '#1c2622'];

export default function ColorInputExample() {
    const [ink, setInk] = useState<string | null>(INKS[1]);
    return (
        <div className="flex w-full max-w-xl flex-col items-center gap-8 sm:flex-row">
            <Field className="sm:w-56">
                <FieldLabel htmlFor="ci-ink">Second ink</FieldLabel>
                <ColorInput id="ci-ink" value={ink} onChange={setInk} swatches={INKS} clearable />
            </Field>
            {/* Paper stays white in the dark */}
            <div className="flex aspect-[7/4] w-full flex-1 flex-col items-center justify-center gap-1 rounded-lg border bg-card shadow-sm [--card:0_0%_100%] [--muted-foreground:154_8%_36%]">
                <span
                    className="font-heading text-4xl font-semibold tracking-[-0.05em] transition-colors duration-normal"
                    style={{ color: ink ?? undefined }}
                >
                    I&amp;T
                </span>
                <span className="text-xs text-muted-foreground">{ink ? 'Two colours' : 'One colour'}</span>
            </div>
        </div>
    );
}
