import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject } from 'react';

export interface LightboxDialogProps extends HTMLAttributes<HTMLDivElement> {
    /** The control that takes focus when the viewer opens: its Close button. */
    initialFocusRef: RefObject<HTMLElement | null>;
    zIndex: number;
    onClose: () => void;
    children: ReactNode;
}

/**
 * The modal shell both viewers render in. It is announced as a dialog, takes focus when it opens, keeps Tab inside,
 * closes on Escape and gives focus back to whatever opened it. Opened from inside another dialog built on the same
 * primitive (the UI kit's Dialog), it stacks above that one: the outer dialog lets go of focus and Escape until this
 * one closes. Mount it only while the viewer is open. Name it with a `LightboxTitle` inside.
 */
export function LightboxDialog({
    initialFocusRef,
    zIndex,
    onClose,
    style,
    children,
    ...contentProps
}: LightboxDialogProps) {
    const contentStyle: CSSProperties = { ...style, zIndex };
    // Read on the first render, before the dialog moves focus: the control that opened the viewer. The primitive
    // would return focus to a Dialog.Trigger, and the viewer has none.
    const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));

    // The primitive locks scrolling through its Overlay, which the viewer does not render: lock the page here.
    useEffect(() => {
        const originalOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = originalOverflow;
        };
    }, []);

    return (
        <Dialog.Root
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <Dialog.Portal>
                <Dialog.Content
                    {...contentProps}
                    aria-modal="true"
                    aria-describedby={undefined}
                    style={contentStyle}
                    data-medialightbox
                    onOpenAutoFocus={(event) => {
                        const target = initialFocusRef.current;
                        if (!target) return;
                        event.preventDefault();
                        target.focus();
                    }}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
                    }}
                >
                    {children}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/** The viewer's accessible name. Wrap a visible heading with `asChild`, or give it `className="sr-only"`. */
export const LightboxTitle = Dialog.Title;
