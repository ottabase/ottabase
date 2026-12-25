import { GlideMarker, ToggleGroup, ToggleGroupItem, useGlide } from '@ottabase/ui';
import { useState } from 'react';

const PLACES = ['Orders', 'Proofs', 'Paper stock', 'People'];
const VARIANTS = ['pill', 'line', 'tile', 'rail'] as const;
type Variant = (typeof VARIANTS)[number];

/** A ref on the list, a marker inside it, and `data-glide-item` on what the marker may rest on. */
function Places({ variant }: { variant: Variant }) {
    const [place, setPlace] = useState('Proofs');
    const list = useGlide<HTMLElement>();
    return (
        <nav
            ref={list}
            aria-label="Shop"
            className={`relative isolate flex ${variant === 'rail' ? 'w-52 flex-col gap-px' : 'gap-1'}`}
        >
            <GlideMarker variant={variant} />
            {PLACES.map((name) => (
                <button
                    key={name}
                    type="button"
                    data-glide-item=""
                    aria-current={place === name ? 'page' : undefined}
                    onClick={() => setPlace(name)}
                    className="flex h-10 items-center whitespace-nowrap rounded-md px-2.5 text-left text-[0.9375rem] font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-[current=page]:text-foreground sm:px-4"
                >
                    {name}
                </button>
            ))}
        </nav>
    );
}

export default function GlideExample() {
    const [variant, setVariant] = useState<Variant>('pill');
    return (
        <div className="flex min-h-56 w-full flex-col items-center justify-between gap-9">
            <div className="flex flex-1 items-center">
                <Places key={variant} variant={variant} />
            </div>
            <ToggleGroup
                type="single"
                value={variant}
                onValueChange={(value) => value && setVariant(value as Variant)}
                aria-label="Marker"
            >
                {VARIANTS.map((name) => (
                    <ToggleGroupItem key={name} value={name} className="font-mono text-xs">
                        {name}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
        </div>
    );
}
