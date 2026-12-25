import { Rating } from '@ottabase/ui';
import { useState, type CSSProperties } from 'react';

const WORDS = ['Not rated yet', 'Reprint it', 'Passable', 'Good', 'Very good', 'Framed it'];

/** Any shape can be the mark: it only has to pass `className` on. */
function Drop({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
            <path
                d="M12 2.5c-3.7 5-6.2 8.4-6.2 11.6a6.2 6.2 0 0 0 12.4 0c0-3.2-2.5-6.6-6.2-11.6Z"
                stroke="currentColor"
                strokeLinejoin="round"
            />
        </svg>
    );
}

export default function RatingExample() {
    const [stars, setStars] = useState(4);
    const [ink, setInk] = useState(2.5);
    return (
        <dl className="grid grid-cols-[auto_auto_minmax(5.5rem,auto)] items-center gap-x-4 gap-y-5 text-sm sm:gap-x-10">
            <dt className="font-medium">Yours</dt>
            <dd>
                <Rating aria-label="Yours" size="lg" value={stars} onValueChange={setStars} />
            </dd>
            <dd className="text-muted-foreground">{WORDS[stars]}</dd>

            <dt className="font-medium">Ink</dt>
            <dd>
                <Rating
                    aria-label="Ink"
                    size="lg"
                    icon={Drop}
                    step={0.5}
                    value={ink}
                    onValueChange={setInk}
                    getValueText={(value, max) => `${value} of ${max} drops`}
                    style={{ '--rating-color': 'hsl(var(--info))' } as CSSProperties}
                />
            </dd>
            <dd className="tabular-nums text-muted-foreground">{ink} of 5</dd>

            <dt className="font-medium">Everyone</dt>
            <dd>
                <Rating readOnly value={4.3} />
            </dd>
            <dd className="tabular-nums text-muted-foreground">4.3 from 128</dd>
        </dl>
    );
}
