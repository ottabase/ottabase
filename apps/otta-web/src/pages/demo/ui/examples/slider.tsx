import { Label, Slider } from '@ottabase/ui';
import { useState } from 'react';

export default function SliderExample() {
    const [depth, setDepth] = useState([40]);
    const [price, setPrice] = useState([90, 320]);
    return (
        <div className="grid w-full max-w-2xl items-center gap-x-12 gap-y-8 xl:grid-cols-2">
            {/* The slider presses the letters into the paper */}
            <p
                aria-hidden="true"
                className="grid aspect-[2/1] place-items-center rounded-lg border bg-card font-heading text-6xl font-bold tracking-[-0.06em] shadow-sm"
                style={{
                    color: `hsl(var(--foreground) / ${0.06 + depth[0] / 160})`,
                    textShadow: `0 ${depth[0] / 45}px 0 hsl(var(--background))`,
                }}
            >
                Fern
            </p>
            <div className="flex flex-col gap-9">
                <div className="flex flex-col gap-4">
                    <div className="flex items-baseline justify-between text-sm">
                        <Label id="sl-depth">Depth of the impression</Label>
                        <span className="tabular-nums text-muted-foreground">{depth[0]}%</span>
                    </div>
                    <Slider value={depth} onValueChange={setDepth} max={100} aria-label="Depth of the impression" />
                </div>
                <div className="flex flex-col gap-4">
                    <div className="flex items-baseline justify-between text-sm">
                        <Label>Price of a run</Label>
                        <span className="tabular-nums text-muted-foreground">
                            ${price[0]} to ${price[1]}
                        </span>
                    </div>
                    <Slider
                        value={price}
                        onValueChange={setPrice}
                        min={0}
                        max={500}
                        step={10}
                        minStepsBetweenThumbs={3}
                        thumbLabels={['Lowest price', 'Highest price']}
                    />
                </div>
            </div>
        </div>
    );
}
