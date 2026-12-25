import {
    Button,
    Drawer,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
} from '@ottabase/ui';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';

export default function DrawerExample() {
    const [copies, setCopies] = useState(120);
    return (
        <Drawer>
            <DrawerTrigger asChild>
                <Button variant="outline">Change the number of copies</Button>
            </DrawerTrigger>
            <DrawerContent>
                <div className="mx-auto flex w-full max-w-sm flex-col">
                    <DrawerHeader>
                        <DrawerTitle>How many copies</DrawerTitle>
                        <DrawerDescription>Fifty or more cost less each.</DrawerDescription>
                    </DrawerHeader>
                    <div className="flex items-center justify-between px-6 py-4">
                        <Button
                            variant="outline"
                            size="icon-lg"
                            aria-label="Ten fewer"
                            disabled={copies <= 10}
                            onClick={() => setCopies(copies - 10)}
                        >
                            <Minus />
                        </Button>
                        <span className="font-heading text-6xl font-semibold tabular-nums tracking-[-0.05em]">
                            {copies}
                        </span>
                        <Button
                            variant="outline"
                            size="icon-lg"
                            aria-label="Ten more"
                            onClick={() => setCopies(copies + 10)}
                        >
                            <Plus />
                        </Button>
                    </div>
                    <DrawerFooter>
                        <DrawerClose asChild>
                            <Button size="lg">Print {copies}</Button>
                        </DrawerClose>
                    </DrawerFooter>
                </div>
            </DrawerContent>
        </Drawer>
    );
}
