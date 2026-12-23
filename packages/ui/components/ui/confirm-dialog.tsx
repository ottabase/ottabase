import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from './alert-dialog';
import { buttonVariants } from './button';

export type ConfirmDialogTone = 'default' | 'destructive' | 'unsaved-changes';

export interface ConfirmDialogProps extends Omit<React.ComponentPropsWithoutRef<typeof AlertDialog>, 'children'> {
    title?: React.ReactNode;
    /**
     * Keeps a semantic title in the DOM for screen readers while hiding it visually.
     * Useful when the product design does not want a visible title.
     */
    hideTitle?: boolean;
    /**
     * Accessible fallback title when `title` is omitted. Defaults to "Confirm action".
     */
    a11yTitle?: React.ReactNode;
    description?: React.ReactNode;
    children?: React.ReactNode;
    trigger?: React.ReactElement;
    tone?: ConfirmDialogTone;
    primaryActionText?: React.ReactNode;
    secondaryActionText?: React.ReactNode;
    confirmLabel?: React.ReactNode;
    cancelLabel?: React.ReactNode;
    onConfirm?: React.MouseEventHandler<HTMLButtonElement>;
    onCancel?: React.MouseEventHandler<HTMLButtonElement>;
    contentProps?: React.ComponentPropsWithoutRef<typeof AlertDialogContent>;
    confirmProps?: Omit<React.ComponentPropsWithoutRef<typeof AlertDialogAction>, 'children' | 'onClick'>;
    cancelProps?: Omit<React.ComponentPropsWithoutRef<typeof AlertDialogCancel>, 'children' | 'onClick'>;
}

/**
 * The one confirmation dialog: an AlertDialog with a title, optional description and a
 * cancel/confirm pair. `destructive` paints the confirm action solid red; `unsaved-changes`
 * is the question asked when somebody leaves with changes, and brings its own words. The way back comes first in every tone.
 */
function ConfirmDialog({
    title,
    hideTitle = false,
    a11yTitle,
    description,
    children,
    trigger,
    tone = 'default',
    primaryActionText,
    secondaryActionText,
    confirmLabel,
    cancelLabel,
    onConfirm,
    onCancel,
    contentProps,
    confirmProps,
    cancelProps,
    ...rootProps
}: ConfirmDialogProps) {
    const isDestructiveTone = tone === 'destructive' || tone === 'unsaved-changes';
    const isUnsavedChangesTone = tone === 'unsaved-changes';
    const resolvedConfirmLabel = primaryActionText ?? confirmLabel ?? (isUnsavedChangesTone ? 'Leave' : 'Confirm');
    const resolvedCancelLabel =
        secondaryActionText ?? cancelLabel ?? (isUnsavedChangesTone ? 'Keep editing' : 'Cancel');
    const heading = title ?? (isUnsavedChangesTone && !a11yTitle ? 'Leave without saving?' : undefined);
    const resolvedTitle = heading ?? a11yTitle ?? 'Confirm action';
    const resolvedDescription =
        description ?? (isUnsavedChangesTone ? 'Your changes on this page will be lost.' : null);
    const { className: contentClassName, ...restContentProps } = contentProps ?? {};
    const { className: confirmClassName, ...restConfirmProps } = confirmProps ?? {};
    const { className: cancelClassName, ...restCancelProps } = cancelProps ?? {};
    const confirmAction = (
        <AlertDialogAction
            className={cn(isDestructiveTone ? buttonVariants({ variant: 'destructive' }) : undefined, confirmClassName)}
            onClick={onConfirm}
            {...restConfirmProps}
        >
            {resolvedConfirmLabel}
        </AlertDialogAction>
    );
    const cancelAction = (
        <AlertDialogCancel className={cancelClassName} onClick={onCancel} {...restCancelProps}>
            {resolvedCancelLabel}
        </AlertDialogCancel>
    );

    return (
        <AlertDialog {...rootProps}>
            {trigger ? <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger> : null}
            <AlertDialogContent className={contentClassName} {...restContentProps}>
                <AlertDialogHeader>
                    <AlertDialogTitle className={hideTitle || !heading ? 'sr-only' : undefined}>
                        {resolvedTitle}
                    </AlertDialogTitle>
                    {resolvedDescription ? (
                        <AlertDialogDescription>{resolvedDescription}</AlertDialogDescription>
                    ) : null}
                </AlertDialogHeader>
                {children}
                <AlertDialogFooter>
                    {cancelAction}
                    {confirmAction}
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

export { ConfirmDialog };
