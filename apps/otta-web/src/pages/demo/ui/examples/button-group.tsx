import {
    Button,
    ButtonGroup,
    ButtonGroupSeparator,
    ButtonGroupText,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import { ChevronDown, Clock, FileDown, Minus, Plus } from 'lucide-react';
import { useState } from 'react';

export default function ButtonGroupExample() {
    const [zoom, setZoom] = useState(100);
    return (
        <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-8">
            <ButtonGroup aria-label="Zoom">
                <Button
                    variant="outline"
                    size="icon"
                    aria-label="Zoom out"
                    disabled={zoom <= 50}
                    onClick={() => setZoom(zoom - 25)}
                >
                    <Minus />
                </Button>
                <ButtonGroupText className="w-16 justify-center tabular-nums" aria-live="polite">
                    {zoom}%
                </ButtonGroupText>
                <Button
                    variant="outline"
                    size="icon"
                    aria-label="Zoom in"
                    disabled={zoom >= 200}
                    onClick={() => setZoom(zoom + 25)}
                >
                    <Plus />
                </Button>
            </ButtonGroup>

            <ButtonGroup>
                <Button>Send to press</Button>
                <ButtonGroupSeparator className="bg-primary-hover" />
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button size="icon" aria-label="Other ways to send">
                            <ChevronDown />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem>
                            <Clock />
                            Send tonight at eight
                        </DropdownMenuItem>
                        <DropdownMenuItem>
                            <FileDown />
                            Save the plate only
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </ButtonGroup>

            <ButtonGroup orientation="vertical" aria-label="Export">
                <Button variant="outline">Export as PDF</Button>
                <Button variant="outline">Export as SVG</Button>
            </ButtonGroup>
        </div>
    );
}
