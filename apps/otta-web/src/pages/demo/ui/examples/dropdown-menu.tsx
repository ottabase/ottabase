import {
    Button,
    ContextMenu,
    ContextMenuCheckboxItem,
    ContextMenuContent,
    ContextMenuGroup,
    ContextMenuItem,
    ContextMenuLabel,
    ContextMenuRadioGroup,
    ContextMenuRadioItem,
    ContextMenuSeparator,
    ContextMenuShortcut,
    ContextMenuSub,
    ContextMenuSubContent,
    ContextMenuSubTrigger,
    ContextMenuTrigger,
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import { ChevronDown, Copy, FileDown, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

export default function MenusExample() {
    const [rush, setRush] = useState(true);
    const [paper, setPaper] = useState('cotton');
    return (
        <div className="grid w-full max-w-2xl items-center gap-8 sm:grid-cols-[auto_minmax(0,1fr)]">
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="justify-self-center">
                        FH-1042
                        <ChevronDown />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-60">
                    <DropdownMenuGroup>
                        <DropdownMenuItem>
                            <Pencil />
                            Rename
                            <DropdownMenuShortcut>F2</DropdownMenuShortcut>
                        </DropdownMenuItem>
                        <DropdownMenuItem>
                            <Copy />
                            Print it again
                        </DropdownMenuItem>
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                <FileDown />
                                Export
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                <DropdownMenuItem>As a PDF</DropdownMenuItem>
                                <DropdownMenuItem disabled>As a plate</DropdownMenuItem>
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem checked={rush} onCheckedChange={setRush}>
                        Rush job
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Paper</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={paper} onValueChange={setPaper}>
                        <DropdownMenuRadioItem value="cotton">Cotton</DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="board">Board</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive">
                        <Trash2 />
                        Cancel the order
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>

            <ContextMenu>
                <ContextMenuTrigger className="flex h-40 select-none items-center justify-center rounded-xl border border-dashed border-input text-sm text-muted-foreground data-[state=open]:border-primary data-[state=open]:text-accent-foreground">
                    Right-click, or hold, anywhere here
                </ContextMenuTrigger>
                <ContextMenuContent className="w-56">
                    <ContextMenuGroup>
                        <ContextMenuItem>
                            Paste here
                            <ContextMenuShortcut>Ctrl V</ContextMenuShortcut>
                        </ContextMenuItem>
                        <ContextMenuSub>
                            <ContextMenuSubTrigger>Align</ContextMenuSubTrigger>
                            <ContextMenuSubContent>
                                <ContextMenuItem>To the fold</ContextMenuItem>
                                <ContextMenuItem>To the edge</ContextMenuItem>
                            </ContextMenuSubContent>
                        </ContextMenuSub>
                    </ContextMenuGroup>
                    <ContextMenuSeparator />
                    <ContextMenuCheckboxItem checked={rush} onCheckedChange={setRush}>
                        Rush job
                    </ContextMenuCheckboxItem>
                    <ContextMenuSeparator />
                    <ContextMenuLabel>Paper</ContextMenuLabel>
                    <ContextMenuRadioGroup value={paper} onValueChange={setPaper}>
                        <ContextMenuRadioItem value="cotton">Cotton</ContextMenuRadioItem>
                        <ContextMenuRadioItem value="board">Board</ContextMenuRadioItem>
                    </ContextMenuRadioGroup>
                </ContextMenuContent>
            </ContextMenu>
        </div>
    );
}
