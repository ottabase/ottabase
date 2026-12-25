import { ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { CopyAsControl, TokenWall, type CopyAs, type WallPart } from './TokenWall';
import { XRay } from './XRay';

const SETUP = `/* The app's one stylesheet */
@import '@ottabase/ui-tailwind/styles/tailwind.base.css';
@import '@ottabase/ui/styles.css';

/* Then a class reads a variable, and the variable is yours */
.shop {
    --primary: 340 65% 52%;
    --radius: 0.25rem;
}`;

export function UiTailwindDemoPage() {
    const [part, setPart] = useState<WallPart>('colour');
    const [copyAs, setCopyAs] = useState<CopyAs>('class');
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Every class reads a variable, and a brand kit fills the variables. So a component is written once and wears any brand." />

            <Stage
                title="See through it"
                description="Point at a part of the card, or press it to hold on. Change a value beside it and see what else was reading it."
                bleed
                code={SETUP}
                language="css"
            >
                <XRay />
            </Stage>

            <Stage
                title="Every token"
                description="Press one to copy it."
                bleed
                controls={
                    <>
                        <ToggleGroup
                            type="single"
                            value={part}
                            onValueChange={(value) => value && setPart(value as WallPart)}
                            aria-label="Kind of token"
                        >
                            <ToggleGroupItem value="colour">Colour</ToggleGroupItem>
                            <ToggleGroupItem value="shape">Shape</ToggleGroupItem>
                            <ToggleGroupItem value="type">Type</ToggleGroupItem>
                            <ToggleGroupItem value="motion">Motion</ToggleGroupItem>
                        </ToggleGroup>
                        <StageControl label="Copy the" className="sm:ml-auto">
                            <CopyAsControl value={copyAs} onChange={setCopyAs} />
                        </StageControl>
                    </>
                }
            >
                <TokenWall part={part} copyAs={copyAs} />
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Dark is not a second set of classes',
                        text: 'The same variables hold other values in the dark, so there is no dark: to write for a colour.',
                    },
                    {
                        title: 'A part can have its own',
                        text: 'Set a variable on any element and what is inside follows. That is how a kit is previewed without touching the app.',
                    },
                    {
                        title: 'See-through still works',
                        text: 'Colours are stored as channels, so bg-primary/20 is a fifth of whatever the brand is.',
                    },
                ]}
            />
        </div>
    );
}
