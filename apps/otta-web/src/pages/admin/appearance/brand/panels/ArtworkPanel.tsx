import { Alert, AlertDescription, Button, ConfirmDialog, Spinner, cn } from '@ottabase/ui';
import { ImageUp, Trash2 } from 'lucide-react';
import { useCallback, useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { brandKitApi, type BrandKitItem } from '../brandApi';

type LogoType = 'logo' | 'logo-dark' | 'icon' | 'og-image' | 'email-logo';
export type LogoField = 'logoKey' | 'logoDarkKey' | 'iconKey' | 'ogImageKey' | 'emailLogoKey';
export type Logos = Record<LogoField, string | null>;

interface Artwork {
    type: LogoType;
    field: LogoField;
    label: string;
    /** What to send, in one line. */
    ask: string;
    accept: string;
}

const VECTOR = 'image/svg+xml,image/png,image/webp,image/jpeg';
const RASTER = 'image/png,image/jpeg,image/webp';

const ARTWORK: Artwork[] = [
    { type: 'logo', field: 'logoKey', label: 'Logo', ask: 'SVG or a clear PNG, 400 wide or more', accept: VECTOR },
    {
        type: 'logo-dark',
        field: 'logoDarkKey',
        label: 'Logo for the dark',
        ask: 'The same, in light ink',
        accept: VECTOR,
    },
    { type: 'icon', field: 'iconKey', label: 'Icon', ask: 'Square SVG or PNG, 512 or more', accept: VECTOR },
    { type: 'og-image', field: 'ogImageKey', label: 'Link preview', ask: 'PNG or JPG, 1200 by 630', accept: RASTER },
    {
        type: 'email-logo',
        field: 'emailLogoKey',
        label: 'Email logo',
        ask: 'PNG or JPG, about 400 wide. Mail apps do not draw SVG',
        accept: RASTER,
    },
];

const MAX_BYTES = 5 * 1024 * 1024;

export const fileAddress = (key: string | null | undefined, base: string) =>
    key && base ? `${base.replace(/\/$/, '')}/${key}` : undefined;

export function logosOf(kit: Partial<Record<LogoField, string | null>>, base: string) {
    return {
        logo: fileAddress(kit.logoKey, base),
        logoDark: fileAddress(kit.logoDarkKey, base),
        icon: fileAddress(kit.iconKey, base),
    };
}

/** Each picture in the place it will be seen: a header, a browser tab, a chat, an email. */
export function ArtworkPanel({
    kitId,
    logos,
    base,
    brandName,
    tagline,
    onChanged,
}: {
    kitId?: string;
    logos: Logos;
    base: string;
    brandName: string;
    tagline: string;
    onChanged: (field: LogoField, key: string | null) => void;
}) {
    const [busy, setBusy] = useState<LogoType | null>(null);
    const [removing, setRemoving] = useState<Artwork | null>(null);

    const upload = useCallback(
        async (artwork: Artwork, file: File) => {
            if (!kitId) return;
            if (!file.type.startsWith('image/')) {
                toast.error('That file is not a picture', { description: artwork.ask });
                return;
            }
            if (artwork.accept === RASTER && file.type === 'image/svg+xml') {
                toast.error('An SVG does not work here', { description: artwork.ask });
                return;
            }
            if (file.size > MAX_BYTES) {
                toast.error('That picture is over 5 MB', { description: 'Make it smaller and try again.' });
                return;
            }
            setBusy(artwork.type);
            try {
                const { key } = await brandKitApi.uploadLogo(kitId, artwork.type, file);
                onChanged(artwork.field, key);
                toast.success(`${artwork.label} saved`);
            } catch (error) {
                const said =
                    error instanceof Response ? await error.text() : error instanceof Error ? error.message : '';
                toast.error('The picture was not saved', { description: said || 'Try again in a moment.' });
            } finally {
                setBusy(null);
            }
        },
        [kitId, onChanged],
    );

    const remove = async (artwork: Artwork) => {
        setRemoving(null);
        if (!kitId) return;
        setBusy(artwork.type);
        try {
            await brandKitApi.update(kitId, { [artwork.field]: null } satisfies Partial<BrandKitItem>);
            onChanged(artwork.field, null);
            toast.success(`${artwork.label} removed`);
        } catch {
            toast.error(`${artwork.label} was not removed`, { description: 'Try again in a moment.' });
        } finally {
            setBusy(null);
        }
    };

    if (!kitId) {
        return (
            <p className="text-sm leading-relaxed text-muted-foreground">
                Create the kit first. Its logo, icon and link preview go here.
            </p>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                Drop a picture on its place, or press it. It is saved at once and shows up on the app’s next page load.
            </p>
            {!base && (
                <Alert variant="warning">
                    <AlertDescription>
                        Pictures are stored but cannot be shown here. Set{' '}
                        <code className="font-mono">R2_PUBLIC_URL</code> to the address your files are served from.
                    </AlertDescription>
                </Alert>
            )}
            {ARTWORK.map((artwork) => (
                <Place
                    key={artwork.type}
                    artwork={artwork}
                    src={fileAddress(logos[artwork.field], base)}
                    filled={Boolean(logos[artwork.field])}
                    busy={busy === artwork.type}
                    disabled={busy !== null}
                    brandName={brandName}
                    tagline={tagline}
                    onFile={(file) => void upload(artwork, file)}
                    onRemove={() => setRemoving(artwork)}
                />
            ))}
            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Remove the ${removing?.label.toLowerCase()}?`}
                description="Whatever shows it is left without one until you upload another."
                tone="destructive"
                primaryActionText="Remove it"
                secondaryActionText="Cancel"
                onConfirm={() => removing && void remove(removing)}
            />
        </div>
    );
}

function Place({
    artwork,
    src,
    filled,
    busy,
    disabled,
    brandName,
    tagline,
    onFile,
    onRemove,
}: {
    artwork: Artwork;
    src?: string;
    filled: boolean;
    busy: boolean;
    disabled: boolean;
    brandName: string;
    tagline: string;
    onFile: (file: File) => void;
    onRemove: () => void;
}) {
    const id = useId();
    const [over, setOver] = useState(false);
    return (
        <div className="flex flex-col gap-2">
            <div className="flex min-h-8 items-center justify-between gap-3">
                <span className="text-sm font-medium">{artwork.label}</span>
                {filled && (
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove the ${artwork.label.toLowerCase()}`}
                        disabled={disabled}
                        onClick={onRemove}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                )}
            </div>
            <input
                id={id}
                type="file"
                accept={artwork.accept}
                disabled={disabled}
                className="peer sr-only"
                aria-label={`${filled ? 'Replace' : 'Upload'} ${artwork.label.toLowerCase()}`}
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) onFile(file);
                    event.target.value = '';
                }}
            />
            <label
                htmlFor={id}
                data-draw-host
                onDragEnter={() => setOver(true)}
                onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                    event.preventDefault();
                    setOver(false);
                    const file = event.dataTransfer.files[0];
                    if (file && !disabled) onFile(file);
                }}
                className={cn(
                    'group/place relative block cursor-pointer overflow-hidden rounded-lg border transition duration-fast ease-theme hover:border-input peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-disabled:cursor-wait',
                    over && 'border-primary shadow-[inset_0_0_0_1px_hsl(var(--primary))]',
                )}
            >
                <Setting type={artwork.type} src={src} brandName={brandName} tagline={tagline}>
                    {busy ? (
                        <Spinner className="size-4" />
                    ) : (
                        <ImageUp className="draw-line size-4 transition duration-fast ease-theme group-hover/place:text-primary" />
                    )}
                </Setting>
            </label>
            <p className="text-xs leading-snug text-muted-foreground">
                {filled && !src ? 'Stored, not shown here' : artwork.ask}
            </p>
        </div>
    );
}

/** The place a picture is seen in, drawn small, with the picture (or the gap where it goes) in it. */
function Setting({
    type,
    src,
    brandName,
    tagline,
    children,
}: {
    type: LogoType;
    src?: string;
    brandName: string;
    tagline: string;
    /** The upload mark, or the spinner. */
    children: ReactNode;
}) {
    const gap = (className: string) => (
        <span
            className={cn(
                'flex items-center justify-center rounded-sm border border-dashed border-input text-muted-foreground',
                className,
            )}
        >
            {children}
        </span>
    );
    const bar = (width: string) => <span className={cn('h-1.5 rounded-full bg-muted-foreground opacity-30', width)} />;

    if (type === 'icon') {
        return (
            <span className="flex h-16 items-end bg-secondary px-3 pt-3">
                <span className="flex h-full min-w-0 max-w-44 items-center gap-2 rounded-t-md bg-card px-3">
                    {src ? <img src={src} alt="" className="size-4 shrink-0 object-contain" /> : gap('size-6 shrink-0')}
                    <span className="truncate text-xs">{brandName}</span>
                </span>
            </span>
        );
    }
    if (type === 'og-image') {
        return (
            <span className="flex bg-muted p-3">
                <span className="block w-full overflow-hidden rounded-md border bg-card">
                    {src ? (
                        <img src={src} alt="" className="aspect-[1200/630] w-full object-cover" />
                    ) : (
                        gap('aspect-[1200/630] w-full rounded-none border-0 bg-secondary')
                    )}
                    <span className="flex flex-col gap-0.5 px-3 py-2">
                        <span className="truncate text-[0.8125rem] font-medium">{brandName}</span>
                        <span className="truncate text-xs text-muted-foreground">{tagline || 'Your tagline'}</span>
                    </span>
                </span>
            </span>
        );
    }
    if (type === 'email-logo') {
        return (
            <span className="flex flex-col items-center gap-3 bg-muted px-8 pt-4">
                <span className="flex w-full flex-col items-center gap-3 rounded-t-md bg-card px-5 pb-4 pt-5">
                    {src ? <img src={src} alt="" className="h-7 max-w-[60%] object-contain" /> : gap('h-8 w-28')}
                    {bar('w-3/4')}
                    {bar('w-1/2')}
                </span>
            </span>
        );
    }
    return (
        <span
            className={cn(
                'flex h-14 items-center justify-between gap-4 bg-card px-4 text-foreground',
                type === 'logo-dark' && 'dark',
            )}
        >
            {src ? <img src={src} alt="" className="h-6 max-w-[60%] object-contain object-left" /> : gap('h-8 w-28')}
            <span className="flex items-center gap-3">
                {bar('w-8')}
                {bar('w-8')}
                <span className="size-5 rounded-full bg-secondary" />
            </span>
        </span>
    );
}
