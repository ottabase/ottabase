/** The media library as a picker, over whatever asked for a file. The library brings its own heading and actions. */
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ottabase/ui';
import type { ComponentProps } from 'react';
import { MediaLibraryBrowser } from './MediaLibraryBrowser';

export interface MediaPickerDialogProps extends Omit<ComponentProps<typeof MediaLibraryBrowser>, 'mode'> {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function MediaPickerDialog({ open, onOpenChange, title, description, ...library }: MediaPickerDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="block h-[min(54rem,92dvh)] max-w-6xl overflow-y-auto overscroll-contain"
                // The first Escape clears the search, the next one leaves
                onEscapeKeyDown={(event) => {
                    if (event.target instanceof HTMLInputElement && event.target.value) event.preventDefault();
                }}
            >
                <DialogTitle className="sr-only">{title}</DialogTitle>
                <DialogDescription className="sr-only">{description}</DialogDescription>
                <MediaLibraryBrowser {...library} title={title} description={description} mode="picker" />
            </DialogContent>
        </Dialog>
    );
}
