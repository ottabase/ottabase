import {
    Button,
    Command,
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandSeparator,
    CommandShortcut,
    toast,
} from '@ottabase/ui';
import { FilePlus2, PackageCheck, Printer, UserRound } from 'lucide-react';
import { useState } from 'react';

const DO = [
    { name: 'New order', icon: FilePlus2, key: 'N' },
    { name: 'Run the press', icon: Printer, key: 'R' },
    { name: 'Mark as packed', icon: PackageCheck, key: 'P' },
];
const PEOPLE = ['Marie Curie', 'Auguste Escoffier', 'Johannes Gutenberg'];

function Entries({ onPick }: { onPick: (name: string) => void }) {
    return (
        <>
            <CommandInput placeholder="What next" aria-label="What next" />
            <CommandList>
                <CommandEmpty>Nothing by that name. Try “press”.</CommandEmpty>
                <CommandGroup heading="Do">
                    {DO.map(({ name, icon: Icon, key }) => (
                        <CommandItem key={name} onSelect={() => onPick(name)}>
                            <Icon />
                            {name}
                            <CommandShortcut>{key}</CommandShortcut>
                        </CommandItem>
                    ))}
                </CommandGroup>
                <CommandSeparator />
                <CommandGroup heading="People">
                    {PEOPLE.map((name) => (
                        <CommandItem key={name} onSelect={() => onPick(name)}>
                            <UserRound />
                            {name}
                        </CommandItem>
                    ))}
                </CommandGroup>
            </CommandList>
        </>
    );
}

export default function CommandExample() {
    const [open, setOpen] = useState(false);
    const pick = (name: string) => {
        setOpen(false);
        toast(`You chose ${name}`);
    };
    return (
        <div className="flex w-full max-w-md flex-col items-center gap-5">
            <Command className="h-auto rounded-xl border shadow-md">
                <Entries onPick={pick} />
            </Command>
            <Button variant="outline" onClick={() => setOpen(true)}>
                Open it over the page
            </Button>
            <CommandDialog open={open} onOpenChange={setOpen}>
                <Entries onPick={pick} />
            </CommandDialog>
        </div>
    );
}
