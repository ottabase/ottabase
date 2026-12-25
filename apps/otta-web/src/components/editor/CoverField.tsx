/** The picture at the top of a post: shown as readers will see it, replaced by dropping another on it. */
import { useFileDrag } from '@/components/media-library/useFileDrag';
import { MediaPickerDialog } from '@/components/media-library/MediaPickerDialog';
import type { MediaSelectionPayload } from '@ottabase/medialibrary';
import type { HeroImage } from '@ottabase/ottablog';
import {
    Button,
    cn,
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    NumberInput,
    Popover,
    PopoverContent,
    PopoverTrigger,
    Spinner,
    Textarea,
} from '@ottabase/ui';
import { fileUrl } from '@ottabase/utils/media';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { ImagePlus, Link2, Replace, Trash2 } from 'lucide-react';
import { useState, type DragEvent } from 'react';

export interface CoverFieldProps {
    value: HeroImage | null;
    onChange: (value: HeroImage | null) => void;
    onPick: (item: MediaSelectionPayload) => boolean;
    onFile: (file: File) => void | Promise<void>;
    /** Takes a typed address; says whether it was one. */
    onAddress: (value: string) => boolean;
    uploading: boolean;
}

/**
 * The cover, where the reader sees it. Without one it is a single line; a picture dragged anywhere over the window
 * opens that line into a place to drop it.
 */
export function CoverField({ value, onChange, onPick, onFile, onAddress, uploading }: CoverFieldProps) {
    const [picking, setPicking] = useState(false);
    const [address, setAddress] = useState('');
    const [addressError, setAddressError] = useState(false);
    const near = useFileDrag() > 0;
    const [over, setOver] = useState(false);

    const drop = {
        onDragOver: (event: DragEvent<HTMLElement>) => {
            event.preventDefault();
            setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (event: DragEvent<HTMLElement>) => {
            event.preventDefault();
            setOver(false);
            const file = event.dataTransfer.files?.[0];
            if (file) void onFile(file);
        },
    };

    const submitAddress = () => {
        if (!address.trim()) return;
        const ok = onAddress(address);
        setAddressError(!ok);
        if (ok) setAddress('');
    };

    const addressField = (
        <Field data-invalid={addressError ? true : undefined}>
            <FieldLabel htmlFor="cover-address">Image address</FieldLabel>
            <div className="flex gap-2">
                <Input
                    id="cover-address"
                    type="url"
                    inputMode="url"
                    value={address}
                    aria-invalid={addressError ? true : undefined}
                    onChange={(event) => {
                        setAddress(event.target.value);
                        setAddressError(false);
                    }}
                    onKeyDown={(event) => {
                        if (event.key !== 'Enter') return;
                        event.preventDefault();
                        submitAddress();
                    }}
                    placeholder="https://example.com/photo.jpg"
                />
                <Button type="button" variant="outline" disabled={!address.trim()} onClick={submitAddress}>
                    Use it
                </Button>
            </div>
            {addressError && <FieldError>Start it with https:// so the page can show it.</FieldError>}
        </Field>
    );

    const waiting = near || over || uploading;

    return (
        <>
            {value ? (
                <figure className="group/cover flex flex-col">
                    <div
                        {...drop}
                        className="relative overflow-hidden rounded-lg bg-muted"
                        style={value.maxHeight ? { maxHeight: value.maxHeight } : undefined}
                    >
                        <img
                            src={sanitizeUrl(fileUrl(value.image, 'full'))}
                            alt={value.alt || ''}
                            className={cn('w-full object-cover', !value.maxHeight && 'aspect-[16/9]')}
                        />
                        <span
                            aria-hidden="true"
                            className={cn(
                                'pointer-events-none absolute inset-0 grid place-items-center rounded-lg text-sm font-medium transition duration-normal ease-theme',
                                waiting
                                    ? 'bg-card/85 text-foreground shadow-[inset_0_0_0_2px_hsl(var(--primary))]'
                                    : 'opacity-0',
                            )}
                        >
                            {uploading ? <Spinner className="size-6" /> : 'Drop to replace the cover'}
                        </span>
                        <div className="absolute right-3 top-3 flex gap-1 rounded-md bg-popover p-1 opacity-0 shadow-md transition duration-normal ease-theme focus-within:opacity-100 group-hover/cover:opacity-100 has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100">
                            <Button variant="ghost" size="sm" onClick={() => setPicking(true)}>
                                <Replace className="draw-line" />
                                Replace
                            </Button>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button variant="ghost" size="sm">
                                        {value.alt ? 'Describe' : 'Add alt text'}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" className="flex w-80 flex-col gap-5">
                                    <Field>
                                        <FieldLabel htmlFor="cover-alt">Alt text</FieldLabel>
                                        <Textarea
                                            id="cover-alt"
                                            rows={2}
                                            value={value.alt ?? ''}
                                            onChange={(event) => onChange({ ...value, alt: event.target.value })}
                                            placeholder="Three paper hills under a pale sun"
                                        />
                                        <FieldDescription>What someone who cannot see it should know.</FieldDescription>
                                    </Field>
                                    <Field>
                                        <FieldLabel htmlFor="cover-height">Tallest it may be</FieldLabel>
                                        <NumberInput
                                            id="cover-height"
                                            min={100}
                                            max={3000}
                                            decimalScale={0}
                                            suffix="px"
                                            value={value.maxHeight ?? null}
                                            onChange={(maxHeight) =>
                                                onChange({ ...value, maxHeight: maxHeight ?? undefined })
                                            }
                                            placeholder="Its own height"
                                        />
                                    </Field>
                                    {addressField}
                                </PopoverContent>
                            </Popover>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Remove the cover"
                                onClick={() => onChange(null)}
                            >
                                <Trash2 className="draw-line" />
                            </Button>
                        </div>
                    </div>
                    <input
                        value={value.caption ?? ''}
                        onChange={(event) => onChange({ ...value, caption: event.target.value || undefined })}
                        aria-label="Cover caption"
                        placeholder="Add a caption"
                        className="mt-1.5 h-8 w-full border-0 bg-transparent p-0 text-[0.8125rem] text-muted-foreground outline-hidden placeholder:text-faint-foreground focus:text-foreground"
                    />
                </figure>
            ) : (
                <div
                    {...drop}
                    className={cn(
                        'flex items-center gap-1 rounded-lg border border-transparent transition-all duration-slow ease-theme',
                        waiting
                            ? 'h-44 justify-center border-dashed border-input text-sm font-medium text-subtle-foreground'
                            : 'h-9',
                        over && 'border-solid border-primary bg-accent text-accent-foreground',
                    )}
                >
                    {uploading ? (
                        <span role="status" className="flex items-center gap-2">
                            <Spinner className="size-4" />
                            Uploading the cover
                        </span>
                    ) : waiting ? (
                        <span>Drop it here for the cover</span>
                    ) : (
                        <>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="-ml-3 text-muted-foreground"
                                onClick={() => setPicking(true)}
                            >
                                <ImagePlus className="draw-line" />
                                Add a cover
                            </Button>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button type="button" variant="ghost" size="sm" className="text-muted-foreground">
                                        <Link2 className="draw-line" />
                                        From a link
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)]">
                                    {addressField}
                                </PopoverContent>
                            </Popover>
                        </>
                    )}
                </div>
            )}

            <MediaPickerDialog
                open={picking}
                onOpenChange={setPicking}
                title="Choose a cover"
                description="Pick an image, or upload a new one."
                emptyTitle="No images yet"
                emptyDescription="Upload one to use it as the cover."
                acceptKinds={['image']}
                onSelectItem={(item) => {
                    if (onPick(item)) setPicking(false);
                }}
            />
        </>
    );
}
