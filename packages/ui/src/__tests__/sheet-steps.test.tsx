import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogTitle,
    buttonVariants,
    Sheet,
    SheetContent,
    SheetSteps,
    SheetTitle,
} from '../index';

const ORDERS = ['Tea', 'Ink', 'Rope'];

function Walk({ asking = false }: { asking?: boolean }) {
    const [at, setAt] = useState(0);
    return (
        <Sheet open>
            <SheetContent aria-describedby={undefined}>
                <SheetTitle>{ORDERS[at]}</SheetTitle>
                <SheetSteps
                    noun="order"
                    previous={at > 0 ? () => setAt(at - 1) : null}
                    next={at < ORDERS.length - 1 ? () => setAt(at + 1) : null}
                />
                <input aria-label="Note" />
                <AlertDialog open={asking}>
                    <AlertDialogContent aria-describedby={undefined}>
                        <AlertDialogTitle>Delete it?</AlertDialogTitle>
                        <AlertDialogAction className={buttonVariants({ variant: 'destructive' })}>
                            Delete
                        </AlertDialogAction>
                    </AlertDialogContent>
                </AlertDialog>
            </SheetContent>
        </Sheet>
    );
}

const sheet = () => document.querySelector<HTMLElement>('[data-slot="sheet-content"]')!;
const title = () => document.querySelector('[data-slot="sheet-title"]')!.textContent;

describe('SheetSteps', () => {
    it('walks with its buttons and with J and K', () => {
        render(<Walk />);
        fireEvent.click(screen.getByRole('button', { name: 'Next order (J)' }));
        expect(title()).toBe('Ink');
        fireEvent.keyDown(sheet(), { key: 'j' });
        expect(title()).toBe('Rope');
        fireEvent.keyDown(sheet(), { key: 'k' });
        expect(title()).toBe('Ink');
    });

    it('keeps the keyboard in the sheet when the pressed button is switched off', () => {
        render(<Walk />);
        fireEvent.keyDown(sheet(), { key: 'j' });
        const next = screen.getByRole('button', { name: 'Next order (J)' });
        next.focus();
        fireEvent.click(next);
        expect(title()).toBe('Rope');
        expect(document.activeElement).toBe(sheet());
    });

    it('stays where it is while somebody types, or answers a question above it', () => {
        const { rerender } = render(<Walk />);
        fireEvent.keyDown(screen.getByLabelText('Note'), { key: 'j' });
        expect(title()).toBe('Tea');
        rerender(<Walk asking />);
        fireEvent.keyDown(screen.getByRole('button', { name: 'Delete' }), { key: 'j' });
        expect(title()).toBe('Tea');
    });

    it('a red confirm stays red under the pointer', () => {
        render(<Walk asking />);
        const classes = screen.getByRole('button', { name: 'Delete' }).className.split(' ');
        expect(classes).toContain('hover:bg-destructive');
        expect(classes.filter((name) => name.includes('primary'))).toEqual([]);
    });
});
