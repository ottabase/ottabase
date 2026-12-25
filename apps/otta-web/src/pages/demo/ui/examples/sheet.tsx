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
    SheetTitle,
    SheetTrigger,
    StatusChip,
    Textarea,
} from '@ottabase/ui';

const SIDES = ['right', 'left', 'top', 'bottom'] as const;

export default function SheetExample() {
    return (
        <div className="flex flex-wrap justify-center gap-2.5">
            {SIDES.map((side) => (
                <Sheet key={side}>
                    <SheetTrigger asChild>
                        <Button variant={side === 'right' ? 'outline' : 'ghost'}>From the {side}</Button>
                    </SheetTrigger>
                    <SheetContent side={side} className="gap-6">
                        <SheetHeader>
                            <SheetTitle>Wedding invitations</SheetTitle>
                            <SheetDescription>For Marie Curie, due on Friday</SheetDescription>
                        </SheetHeader>
                        <DataList className="gap-x-8 gap-y-3">
                            <DataListItem>
                                <DataListLabel>Stage</DataListLabel>
                                <DataListValue>
                                    <StatusChip tone="amber">Proof sent</StatusChip>
                                </DataListValue>
                            </DataListItem>
                            <DataListItem>
                                <DataListLabel>Paper</DataListLabel>
                                <DataListValue>Cotton white, 600 gsm</DataListValue>
                            </DataListItem>
                        </DataList>
                        <Textarea aria-label="Note" placeholder="A note for the printer" rows={3} />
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
