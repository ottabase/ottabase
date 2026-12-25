import type { LayoutConfig } from '@ottabase/ottalayout';
import {
    Alert,
    AlertDescription,
    Button,
    Field,
    FieldError,
    FieldLabel,
    Input,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { Monitor, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { FrameControls } from './FrameControls';
import { FrameDrawing, type FramePart } from './FrameDrawing';
import { sayFrame, type Frame } from './frame';

/** A frame of your own: its drawing on top, redrawn with every choice below it. */
export function FrameSheet({
    frame,
    isNew,
    taken,
    saving,
    problem,
    onClose,
    onSave,
}: {
    frame: Frame;
    isNew: boolean;
    /** Names already used, in lower case. */
    taken: string[];
    saving: boolean;
    /** Why the last save did not go through. */
    problem: string | null;
    onClose: () => void;
    onSave: (name: string, config: LayoutConfig) => void;
}) {
    const [name, setName] = useState(isNew ? '' : frame.name);
    const [config, setConfig] = useState(frame.config);
    const [tried, setTried] = useState(false);
    const [size, setSize] = useState<'wide' | 'phone'>('wide');
    const [lit, setLit] = useState<FramePart | null>(null);
    const duplicate = taken.includes(name.trim().toLowerCase());

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="gap-0 overflow-hidden p-0 max-sm:w-[calc(100%-1rem)]">
                <SheetHeader className="px-6 pb-4 pt-6">
                    <SheetTitle>{isNew ? 'New frame' : frame.name}</SheetTitle>
                    <SheetDescription>
                        {isNew
                            ? `Starts as ${frame.name}. Change what you like.`
                            : 'Every rule that uses it changes with it.'}
                    </SheetDescription>
                </SheetHeader>

                <div className="flex flex-col items-center gap-3 border-y bg-background px-6 py-5">
                    <div className="flex h-[min(15rem,30dvh)] w-full items-center justify-center">
                        <FrameDrawing
                            config={config}
                            size={size}
                            lit={lit}
                            scrolls
                            className={size === 'phone' ? 'h-full' : 'max-h-full w-full max-w-[24rem]'}
                        />
                    </div>
                    <div className="flex w-full items-center justify-between gap-4">
                        <p className="min-w-0 text-[0.8125rem] text-muted-foreground" aria-live="polite">
                            {sayFrame(config)}
                        </p>
                        <ToggleGroup
                            type="single"
                            size="sm"
                            value={size}
                            onValueChange={(value) => value && setSize(value as typeof size)}
                            aria-label="Window"
                        >
                            <ToggleGroupItem value="wide" aria-label="Computer" data-icon-tip="">
                                <Monitor className="draw-line" />
                            </ToggleGroupItem>
                            <ToggleGroupItem value="phone" aria-label="Phone" data-icon-tip="">
                                <Smartphone className="draw-line" />
                            </ToggleGroupItem>
                        </ToggleGroup>
                    </div>
                </div>

                <form
                    id="layout-frame"
                    className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-6 py-6"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (duplicate) return;
                        setTried(true);
                        onSave(name.trim() || (isNew ? frame.base : frame.name), config);
                    }}
                >
                    <Field data-invalid={duplicate || undefined}>
                        <FieldLabel htmlFor="frame-name">Name</FieldLabel>
                        <Input
                            id="frame-name"
                            autoFocus={isNew}
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            placeholder={isNew ? 'Shop' : frame.name}
                            aria-invalid={duplicate || undefined}
                        />
                        {duplicate && <FieldError>Another frame has this name.</FieldError>}
                    </Field>
                    <FrameControls config={config} onChange={setConfig} onTouch={setLit} />
                </form>

                {tried && problem && !saving && (
                    <Alert variant="destructive" className="mx-6 my-3 w-auto">
                        <AlertDescription>{problem}</AlertDescription>
                    </Alert>
                )}
                <SheetFooter className="static m-0">
                    <Button variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" form="layout-frame" loading={saving} disabled={duplicate}>
                        {isNew ? 'Create frame' : 'Save changes'}
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
