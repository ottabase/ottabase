/**
 * The person's picture, changed where it stands: press it for what can be done, or drop a photo on it. Removing it takes
 * away the uploaded file, so a picture from Google or GitHub shows again if there is one.
 */
import { api } from '@/lib/api';
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
    ConfirmDialog,
    Dialog,
    DialogContent,
    DialogTitle,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    cn,
    toast,
} from '@ottabase/ui';
import { Camera, Expand, ExternalLink, ImageUp, Trash2 } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { AvatarEditModal } from './AvatarEditModal';

export interface ProfileAvatarProps {
    image: string | null | undefined;
    initials: string;
    /** The picture the account shows now, after a change. */
    onChange: (image: string | null) => void;
}

export function ProfileAvatar({ image, initials, onChange }: ProfileAvatarProps) {
    const [editing, setEditing] = useState(false);
    const [dropped, setDropped] = useState<File | null>(null);
    const [over, setOver] = useState(false);
    const [viewing, setViewing] = useState(false);
    const [asking, setAsking] = useState(false);

    const edit = (file: File | null) => {
        setDropped(file);
        setEditing(true);
    };

    const onDrop = (event: DragEvent) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (!file) return;
        if (file.type.startsWith('image/')) edit(file);
        else toast.error('That is not a picture', { description: 'Drop a JPEG, PNG, WebP or GIF.' });
    };

    const remove = async () => {
        try {
            // Deletes the uploaded file; `image` is what shows next: the sign-in provider's picture, or none.
            const result = await api<{ image?: string | null }>('/api/users/me/avatar', { method: 'DELETE' });
            const next = result?.image ?? null;
            onChange(next);
            if (next && next === image) {
                toast.info('This picture comes from how you sign in', { description: 'Upload one to replace it.' });
            } else toast.success('Picture removed');
        } catch (error) {
            toast.error('The picture was not removed', {
                description: error instanceof Error ? error.message : 'Try again.',
            });
        }
    };

    const face = (
        <>
            <Avatar className="size-24">
                {image && <AvatarImage src={image} alt="" className="object-cover" />}
                <AvatarFallback className="font-heading text-3xl font-semibold tracking-[-0.04em]">
                    {initials}
                </AvatarFallback>
            </Avatar>
            <span
                aria-hidden="true"
                className={cn(
                    'absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition duration-fast ease-theme group-hover/face:opacity-100 group-focus-visible/face:opacity-100 group-data-[state=open]/face:opacity-100',
                    over && 'opacity-100',
                )}
            >
                {over ? <ImageUp className="size-6" /> : <Camera className="draw-line size-6" />}
            </span>
            {/* At rest a small mark says the picture can be pressed; under a pointer the large one takes over */}
            <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 flex size-8 items-center justify-center rounded-full border-2 border-card bg-secondary text-foreground transition duration-fast ease-theme [@media(hover:hover)]:group-hover/face:scale-75 [@media(hover:hover)]:group-hover/face:opacity-0"
            >
                <Camera className="size-4" />
            </span>
        </>
    );
    const press = cn(
        'group/face relative shrink-0 self-start rounded-full transition duration-fast ease-theme',
        over && 'ring-4 ring-ring/40',
    );
    const drop = {
        onDragOver: (event: DragEvent) => {
            event.preventDefault();
            setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop,
    };

    return (
        <>
            {image ? (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button type="button" aria-label="Your picture: change it" className={press} {...drop}>
                            {face}
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="min-w-52">
                        <DropdownMenuItem onSelect={() => edit(null)}>
                            <Camera />
                            Change picture
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setViewing(true)}>
                            <Expand />
                            See it large
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => window.open(image, '_blank', 'noopener,noreferrer')}>
                            <ExternalLink />
                            Open in a new tab
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setAsking(true)}>
                            <Trash2 />
                            Remove picture
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            ) : (
                <button
                    type="button"
                    aria-label="Add a picture of yourself"
                    onClick={() => edit(null)}
                    className={press}
                    {...drop}
                >
                    {face}
                </button>
            )}

            <AvatarEditModal
                open={editing}
                onOpenChange={setEditing}
                currentImageUrl={image}
                file={dropped}
                onSuccess={(url) => {
                    onChange(url);
                    toast.success('Picture updated');
                }}
                onError={(message) => toast.error('The picture was not saved', { description: message })}
            />

            <Dialog open={viewing} onOpenChange={setViewing}>
                <DialogContent className="flex max-w-lg justify-center p-8">
                    <DialogTitle className="sr-only">Your picture</DialogTitle>
                    {image && (
                        <img
                            src={image}
                            alt="Your picture, large"
                            className="aspect-square max-h-[70vh] w-full max-w-md rounded-full object-cover"
                        />
                    )}
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={asking}
                onOpenChange={setAsking}
                tone="destructive"
                title="Remove your picture?"
                description="The file is deleted. You can add another at any time."
                confirmLabel="Remove"
                onConfirm={() => void remove()}
            />
        </>
    );
}
