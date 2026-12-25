import {
    Button,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { CircleCheck, CloudOff, LockKeyhole, Printer, SearchX } from 'lucide-react';
import { useState } from 'react';

const KINDS = {
    'First run': {
        tone: 'brand',
        icon: Printer,
        title: 'Your first order starts here',
        line: 'Add one by hand, or share the order form and wait.',
        action: <Button>New order</Button>,
    },
    'All clear': {
        tone: 'green',
        icon: CircleCheck,
        title: 'Nothing is waiting',
        line: 'Every proof has an answer.',
        action: null,
    },
    'No match': {
        tone: undefined,
        icon: SearchX,
        title: 'No order says “vellum”',
        line: 'Look for a name or a number instead.',
        action: <Button variant="outline">Clear the search</Button>,
    },
    Failed: {
        tone: 'red',
        icon: CloudOff,
        title: 'The orders did not load',
        line: 'They are safe. This page could not reach them.',
        action: <Button variant="outline">Try again</Button>,
    },
    Locked: {
        tone: 'smoke',
        icon: LockKeyhole,
        title: 'Foil needs the second press',
        line: 'Add it to your plan and this page fills itself.',
        action: <Button variant="outline">See the plans</Button>,
    },
} as const;

export default function EmptyExample() {
    const [kind, setKind] = useState<keyof typeof KINDS>('First run');
    const { tone, icon: Icon, title, line, action } = KINDS[kind];
    return (
        <div className="flex w-full flex-col items-center gap-6">
            <ToggleGroup
                type="single"
                value={kind}
                onValueChange={(value) => value && setKind(value as typeof kind)}
                aria-label="Kind of empty"
                className="max-w-full overflow-x-auto"
            >
                {Object.keys(KINDS).map((name) => (
                    <ToggleGroupItem key={name} value={name}>
                        {name}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
            {/* Keyed, so the icon draws itself again */}
            <Empty key={kind} tone={tone} className="min-h-72 w-full">
                <EmptyIcon>
                    <Icon />
                </EmptyIcon>
                <EmptyTitle>{title}</EmptyTitle>
                <EmptyDescription>{line}</EmptyDescription>
                {action && <EmptyContent>{action}</EmptyContent>}
            </Empty>
        </div>
    );
}
