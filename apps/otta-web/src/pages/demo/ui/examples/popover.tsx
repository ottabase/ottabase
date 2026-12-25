import {
    Button,
    CopyButton,
    Field,
    FieldLabel,
    Input,
    Popover,
    PopoverContent,
    PopoverTrigger,
    Switch,
} from '@ottabase/ui';
import { Share2 } from 'lucide-react';
import { useState } from 'react';

const LINK = 'https://fernhill.example/proofs/marie';

export default function PopoverExample() {
    const [open, setOpen] = useState(true);
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline">
                    <Share2 />
                    Share the proof
                </Button>
            </PopoverTrigger>
            <PopoverContent className="flex w-80 flex-col gap-4">
                <Field orientation="horizontal">
                    <FieldLabel htmlFor="po-open">Anyone with the link</FieldLabel>
                    <Switch id="po-open" checked={open} onCheckedChange={setOpen} />
                </Field>
                <div className="flex gap-2">
                    <Input
                        readOnly
                        value={LINK}
                        aria-label="Link to the proof"
                        disabled={!open}
                        className="font-mono text-xs"
                    />
                    <CopyButton value={LINK} label="link" variant="outline" size="icon" disabled={!open} />
                </div>
            </PopoverContent>
        </Popover>
    );
}
