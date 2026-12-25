import {
    Button,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Sheet,
    SheetClose,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetSteps,
    SheetTitle,
    SheetTrigger,
    StatusChip,
    Textarea,
} from '@ottabase/ui';
import { useState } from 'react';

const SIDES = ['right', 'left', 'top', 'bottom'] as const;

const JOBS = [
    {
        title: 'Wedding invitations',
        who: 'For Marie Curie, due on Friday',
        stage: 'Proof sent',
        tone: 'amber',
        paper: 'Cotton white, 600 gsm',
    },
    {
        title: 'Notebooks, all unfinished',
        who: 'For Leonardo da Vinci, due whenever',
        stage: 'Waiting for him',
        tone: 'smoke',
        paper: 'Laid cream, 90 gsm',
    },
    {
        title: 'Star charts',
        who: 'For Zheng He, due before the tide',
        stage: 'On the press',
        tone: 'green',
        paper: 'Waxed canvas, 200 gsm',
    },
] as const;

export default function SheetExample() {
    const [at, setAt] = useState(0);
    const job = JOBS[at];
    return (
        <div className="flex flex-wrap justify-center gap-2.5">
            {SIDES.map((side) => (
                <Sheet key={side}>
                    <SheetTrigger asChild>
                        <Button variant={side === 'right' ? 'outline' : 'ghost'}>From the {side}</Button>
                    </SheetTrigger>
                    <SheetContent side={side} className="gap-6">
                        <SheetHeader className="pr-20">
                            <SheetTitle>{job.title}</SheetTitle>
                            <SheetDescription>{job.who}</SheetDescription>
                        </SheetHeader>
                        <SheetSteps
                            noun="job"
                            previous={at > 0 ? () => setAt(at - 1) : null}
                            next={at < JOBS.length - 1 ? () => setAt(at + 1) : null}
                        />
                        <DataList className="gap-x-8 gap-y-3">
                            <DataListItem>
                                <DataListLabel>Stage</DataListLabel>
                                <DataListValue>
                                    <StatusChip tone={job.tone}>{job.stage}</StatusChip>
                                </DataListValue>
                            </DataListItem>
                            <DataListItem>
                                <DataListLabel>Paper</DataListLabel>
                                <DataListValue>{job.paper}</DataListValue>
                            </DataListItem>
                        </DataList>
                        <Textarea key={job.title} aria-label="Note" placeholder="A note for the printer" rows={3} />
                        <SheetFooter>
                            <SheetClose asChild>
                                <Button variant="ghost">Close</Button>
                            </SheetClose>
                            <SheetClose asChild>
                                <Button>Put on the press</Button>
                            </SheetClose>
                        </SheetFooter>
                    </SheetContent>
                </Sheet>
            ))}
        </div>
    );
}
