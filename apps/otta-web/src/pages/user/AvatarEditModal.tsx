/**
 * Choosing and cropping a picture. The cropper owns the whole surface: an empty stage takes a drop or a click, and the
 * current picture (or a file dropped on the avatar) is there from the start.
 */
import { api } from '@/lib/api';
import {
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@ottabase/ui';
import { Cropper } from '@ottabase/ui-cropper';
import '@ottabase/ui-cropper/styles.css';
import { useEffect, useRef, useState } from 'react';

interface AvatarEditModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess: (imageUrl: string) => void;
    onError?: (message: string) => void;
    /** Current avatar URL, loaded into the cropper when the modal opens. */
    currentImageUrl?: string | null;
    /** A file to start with instead of the current picture. */
    file?: File | null;
}

export function AvatarEditModal({
    open,
    onOpenChange,
    onSuccess,
    onError,
    currentImageUrl,
    file,
}: AvatarEditModalProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const cropperRef = useRef<Cropper | null>(null);
    /** Whether any image is in the cropper (picked, dropped or loaded at the start) */
    const [hasLoadedImage, setHasLoadedImage] = useState(false);
    const [isUploading, setIsUploading] = useState(false);

    // Mount cropper when modal opens; destroy on close
    useEffect(() => {
        if (!open) {
            setHasLoadedImage(false);
            cropperRef.current?.destroy();
            cropperRef.current = null;
            return;
        }

        // Wait one tick for the dialog DOM to render
        const raf = requestAnimationFrame(() => {
            if (!containerRef.current) return;

            cropperRef.current = new Cropper(containerRef.current, {
                aspectRatio: 1,
                shape: 'circle',
                height: 320,
                aspectPresets: false,
                // Avatars never need more than this; the crop is downscaled on export
                maxOutput: 512,
                // Fires when any image is loaded (file picker, drop or pre-load URL)
                onImageLoad: () => setHasLoadedImage(true),
            });

            if (file) cropperRef.current.loadFromFile(file);
            else if (currentImageUrl) cropperRef.current.loadFromUrl(currentImageUrl);
        });

        return () => {
            cancelAnimationFrame(raf);
            cropperRef.current?.destroy();
            cropperRef.current = null;
        };
    }, [open, currentImageUrl, file]);

    const handleSave = async () => {
        const cropper = cropperRef.current;
        if (!cropper || !hasLoadedImage) return;

        setIsUploading(true);
        try {
            // PNG for circular crop (transparent corners); JPEG would render them black
            const blob = await cropper.getBlob('image/png');
            const formData = new FormData();
            formData.append('file', new File([blob], 'avatar.png', { type: 'image/png' }));

            // One request: the server stores the file (a new key every time), points the account
            // at it, deletes the previous avatar and answers the URL every view now shows.
            const res = await api<{ success: boolean; image?: string | null }>('/api/users/me/avatar', {
                method: 'PUT',
                body: formData,
            });
            if (!res?.success || !res.image) throw new Error('The upload did not finish. Try again.');
            onSuccess(res.image);
            onOpenChange(false);
        } catch (err) {
            // The dialog stays open with the crop as it was, so trying again costs one press
            onError?.(err instanceof Error ? err.message : 'Try again.');
        } finally {
            setIsUploading(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(next) => !isUploading && onOpenChange(next)}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{currentImageUrl || file ? 'Change your picture' : 'Add a picture'}</DialogTitle>
                    <DialogDescription>Drag to move it, zoom until the circle fits.</DialogDescription>
                </DialogHeader>

                {/* The cropper owns its complete upload and editing surface. */}
                <div ref={containerRef} />

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isUploading}>
                        Cancel
                    </Button>
                    <Button onClick={() => void handleSave()} disabled={!hasLoadedImage} loading={isUploading}>
                        Save picture
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
