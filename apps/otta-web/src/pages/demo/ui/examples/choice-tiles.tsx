import { ChoiceTile, ChoiceTiles } from '@ottabase/ui';
import { useState } from 'react';

const FOLDS = [
    { value: 'flat', title: 'Flat card', description: 'One sheet, both sides', panels: 1 },
    { value: 'half', title: 'Half fold', description: 'Opens like a book', panels: 2 },
    { value: 'letter', title: 'Letter fold', description: 'Three panels, for a menu', panels: 3 },
];

export default function ChoiceTilesExample() {
    const [fold, setFold] = useState('half');
    return (
        <ChoiceTiles aria-label="Fold" value={fold} onValueChange={setFold} className="w-full">
            {FOLDS.map((option) => (
                <ChoiceTile
                    key={option.value}
                    value={option.value}
                    title={option.title}
                    description={option.description}
                    picture={
                        <span className="flex h-28 items-center justify-center gap-px">
                            {Array.from({ length: option.panels }, (_, index) => (
                                <span
                                    key={index}
                                    className="h-16 w-10 border border-input bg-card odd:-skew-y-3 even:skew-y-3 only:skew-y-0"
                                />
                            ))}
                        </span>
                    }
                />
            ))}
        </ChoiceTiles>
    );
}
