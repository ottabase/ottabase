import { Button, SetupStep, SetupSteps } from '@ottabase/ui';
import { useState } from 'react';

const STEPS = [
    { title: 'Put paper in the tray', text: 'Cotton, 600 gsm, the smooth side up.' },
    { title: 'Ink the rollers', text: 'Two passes. A third one fills the letters.' },
    { title: 'Pull a proof', text: 'Hold it to the light before you print the rest.' },
];

export default function SetupStepsExample() {
    const [done, setDone] = useState(1);
    return (
        <SetupSteps
            title="Three steps, and the press runs"
            description="It has not printed today."
            onCheck={() => setDone((count) => (count >= STEPS.length ? 0 : count + 1))}
            note="Each check here does one step."
        >
            {STEPS.map((step, index) => (
                <SetupStep key={step.title} title={step.title} done={index < done}>
                    <p className="text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                    {index === done && (
                        <Button size="sm" variant="outline" className="self-start" onClick={() => setDone(done + 1)}>
                            Done
                        </Button>
                    )}
                </SetupStep>
            ))}
        </SetupSteps>
    );
}
