import {
    Menubar,
    MenubarCheckboxItem,
    MenubarContent,
    MenubarGroup,
    MenubarItem,
    MenubarLabel,
    MenubarMenu,
    MenubarRadioGroup,
    MenubarRadioItem,
    MenubarSeparator,
    MenubarShortcut,
    MenubarSub,
    MenubarSubContent,
    MenubarSubTrigger,
    MenubarTrigger,
} from '@ottabase/ui';
import { useState } from 'react';

export default function MenubarExample() {
    const [marks, setMarks] = useState(true);
    const [unit, setUnit] = useState('mm');
    return (
        <Menubar>
            <MenubarMenu>
                <MenubarTrigger>File</MenubarTrigger>
                <MenubarContent>
                    <MenubarGroup>
                        <MenubarItem>
                            New proof <MenubarShortcut>Ctrl N</MenubarShortcut>
                        </MenubarItem>
                        <MenubarSub>
                            <MenubarSubTrigger>Open recent</MenubarSubTrigger>
                            <MenubarSubContent>
                                <MenubarItem>Bookplates</MenubarItem>
                                <MenubarItem>Menus, second pass</MenubarItem>
                            </MenubarSubContent>
                        </MenubarSub>
                    </MenubarGroup>
                    <MenubarSeparator />
                    <MenubarItem>
                        Print <MenubarShortcut>Ctrl P</MenubarShortcut>
                    </MenubarItem>
                </MenubarContent>
            </MenubarMenu>
            <MenubarMenu>
                <MenubarTrigger>View</MenubarTrigger>
                <MenubarContent>
                    <MenubarCheckboxItem checked={marks} onCheckedChange={setMarks}>
                        Crop marks
                    </MenubarCheckboxItem>
                    <MenubarSeparator />
                    <MenubarLabel>Measure in</MenubarLabel>
                    <MenubarRadioGroup value={unit} onValueChange={setUnit}>
                        <MenubarRadioItem value="mm">Millimetres</MenubarRadioItem>
                        <MenubarRadioItem value="pt">Points</MenubarRadioItem>
                    </MenubarRadioGroup>
                </MenubarContent>
            </MenubarMenu>
            <MenubarMenu>
                <MenubarTrigger disabled>Foil</MenubarTrigger>
            </MenubarMenu>
        </Menubar>
    );
}
