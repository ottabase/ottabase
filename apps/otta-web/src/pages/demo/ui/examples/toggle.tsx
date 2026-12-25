import { Toggle, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Scissors } from 'lucide-react';
import { useState } from 'react';

export default function ToggleExample() {
    const [marks, setMarks] = useState(['bold']);
    const [align, setAlign] = useState('center');
    const [crop, setCrop] = useState(true);
    return (
        <div className="flex w-full max-w-xl flex-col gap-5">
            <div className="flex flex-wrap items-center gap-3">
                <ToggleGroup
                    type="multiple"
                    variant="outline"
                    value={marks}
                    onValueChange={setMarks}
                    aria-label="Type style"
                >
                    <ToggleGroupItem value="bold" aria-label="Bold">
                        <Bold />
                    </ToggleGroupItem>
                    <ToggleGroupItem value="italic" aria-label="Italic">
                        <Italic />
                    </ToggleGroupItem>
                </ToggleGroup>
                <ToggleGroup
                    type="single"
                    value={align}
                    onValueChange={(value) => value && setAlign(value)}
                    aria-label="Alignment"
                >
                    <ToggleGroupItem value="left" aria-label="Left">
                        <AlignLeft />
                    </ToggleGroupItem>
                    <ToggleGroupItem value="center" aria-label="Centre">
                        <AlignCenter />
                    </ToggleGroupItem>
                    <ToggleGroupItem value="right" aria-label="Right">
                        <AlignRight />
                    </ToggleGroupItem>
                </ToggleGroup>
                <Toggle pressed={crop} onPressedChange={setCrop}>
                    <Scissors />
                    Crop marks
                </Toggle>
                <Toggle disabled>Bleed</Toggle>
            </div>
            <p
                className="relative rounded-lg border bg-card px-8 py-10 font-heading text-2xl tracking-[-0.03em] shadow-xs"
                style={{
                    textAlign: align as 'left',
                    fontWeight: marks.includes('bold') ? 700 : 400,
                    fontStyle: marks.includes('italic') ? 'italic' : 'normal',
                }}
            >
                {crop &&
                    [
                        'left-2 top-2',
                        'right-2 top-2 rotate-90',
                        'bottom-2 right-2 rotate-180',
                        'bottom-2 left-2 -rotate-90',
                    ].map((corner) => (
                        <span
                            key={corner}
                            aria-hidden="true"
                            className={`absolute size-3 border-l border-t border-foreground ${corner}`}
                        />
                    ))}
                Set in one line
            </p>
        </div>
    );
}
