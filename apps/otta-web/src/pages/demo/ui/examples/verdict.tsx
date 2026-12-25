import { Button, ToggleGroup, ToggleGroupItem, Verdict } from '@ottabase/ui';
import { useState } from 'react';

export default function VerdictExample() {
    const [broken, setBroken] = useState(false);
    return (
        <div className="flex w-full flex-col gap-6">
            <Verdict
                tone={broken ? 'bad' : 'plain'}
                title={broken ? 'Press two has stopped' : 'Both presses are running'}
                description={
                    broken
                        ? 'The ink ran out at 09:41, eleven sheets into the wedding invitations.'
                        : 'The last sheet came off a minute ago.'
                }
                actions={broken && <Button size="sm">Order ink</Button>}
            />
            <ToggleGroup
                type="single"
                value={broken ? 'bad' : 'plain'}
                onValueChange={(value) => value && setBroken(value === 'bad')}
                className="self-start"
            >
                <ToggleGroupItem value="plain">All is well</ToggleGroupItem>
                <ToggleGroupItem value="bad">Something broke</ToggleGroupItem>
            </ToggleGroup>
        </div>
    );
}
