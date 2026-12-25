import {
    Avatar,
    AvatarFallback,
    Button,
    HoverCard,
    HoverCardContent,
    HoverCardTrigger,
    Kbd,
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@ottabase/ui';
import { Crop, Eye, Pipette, Redo2, Undo2 } from 'lucide-react';

const TOOLS = [
    { name: 'Undo', icon: Undo2, key: 'Z' },
    { name: 'Redo', icon: Redo2, key: 'Y' },
    { name: 'Crop', icon: Crop, key: 'C' },
    { name: 'Pick an ink', icon: Pipette, key: 'I' },
    { name: 'Preview', icon: Eye, key: 'P' },
];

export default function TooltipExample() {
    return (
        <div className="flex flex-wrap items-center justify-center gap-x-12 gap-y-8">
            {/* One provider: after the first tip, the next ones open at once */}
            <TooltipProvider delayDuration={300}>
                <div className="flex gap-0.5 rounded-lg border bg-card p-1 shadow-xs">
                    {TOOLS.map(({ name, icon: Icon, key }) => (
                        <Tooltip key={name}>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label={name}>
                                    <Icon className="draw-line" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <span className="flex items-center gap-2">
                                    {name}
                                    <Kbd>{key}</Kbd>
                                </span>
                            </TooltipContent>
                        </Tooltip>
                    ))}
                </div>
            </TooltipProvider>

            <div className="text-[0.9375rem]">
                Packed by{' '}
                <HoverCard openDelay={150}>
                    <HoverCardTrigger asChild>
                        <a href="#tooltip" className="link-line font-medium">
                            Johannes Gutenberg
                        </a>
                    </HoverCardTrigger>
                    <HoverCardContent className="w-72">
                        <div className="flex gap-3.5">
                            <Avatar className="size-11">
                                <AvatarFallback className="text-sm">JG</AvatarFallback>
                            </Avatar>
                            <div className="flex min-w-0 flex-col gap-1 text-sm">
                                <span className="font-semibold">Johannes Gutenberg</span>
                                <span className="leading-relaxed text-muted-foreground">
                                    Runs the first press. In the shop since 1450.
                                </span>
                            </div>
                        </div>
                    </HoverCardContent>
                </HoverCard>
            </div>
        </div>
    );
}
