import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
    Button,
    ConfirmDialog,
    Dialog,
    DialogContent,
    DialogTitle,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    Kbd,
    SaveBar,
    SearchField,
    Sheet,
    SheetContent,
    SheetTitle,
} from '../../components/ui';
import { SplitPane } from '../../components/ui/split-pane';

/** A press the way a browser does it: the focus moves to the control, then it is clicked. */
function press(control: HTMLElement) {
    fireEvent.pointerDown(control);
    act(() => control.focus());
    fireEvent.click(control);
}
const escape = () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

/** A dialog the way most pages open one: a state, no Trigger. */
function ByState({ kind }: { kind: 'dialog' | 'sheet' | 'confirm' }) {
    const [open, setOpen] = React.useState(false);
    return (
        <>
            <button onClick={() => setOpen(true)}>Edit the order</button>
            {kind === 'confirm' ? (
                <ConfirmDialog
                    open={open}
                    onOpenChange={setOpen}
                    title="Delete it?"
                    confirmLabel="Delete"
                    onConfirm={() => {}}
                />
            ) : kind === 'dialog' ? (
                <Dialog open={open} onOpenChange={setOpen}>
                    <DialogContent aria-describedby={undefined}>
                        <DialogTitle>The order</DialogTitle>
                        <input aria-label="Name" autoFocus />
                    </DialogContent>
                </Dialog>
            ) : (
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetContent aria-describedby={undefined}>
                        <SheetTitle>The order</SheetTitle>
                        <button>Delete</button>
                    </SheetContent>
                </Sheet>
            )}
        </>
    );
}

describe('where the keyboard is', () => {
    it.each(['dialog', 'sheet', 'confirm'] as const)('comes back to what opened a %s by state', async (kind) => {
        render(<ByState kind={kind} />);
        const opener = screen.getByRole('button', { name: 'Edit the order' });
        press(opener);
        const box = await screen.findByRole(kind === 'confirm' ? 'alertdialog' : 'dialog');
        await waitFor(() => expect(box.contains(document.activeElement)).toBe(true));
        escape();
        await waitFor(() => expect(document.activeElement).toBe(opener));
    });

    it('comes back to the button of the menu a dialog was opened from', async () => {
        function FromMenu() {
            const [open, setOpen] = React.useState(false);
            return (
                <>
                    <DropdownMenu>
                        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
                        <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => setOpen(true)}>Rename</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                    <Dialog open={open} onOpenChange={setOpen}>
                        <DialogContent aria-describedby={undefined}>
                            <DialogTitle>Rename</DialogTitle>
                        </DialogContent>
                    </Dialog>
                </>
            );
        }
        render(<FromMenu />);
        const actions = screen.getByRole('button', { name: 'Actions' });
        act(() => actions.focus());
        fireEvent.keyDown(actions, { key: 'Enter' });
        press(await screen.findByRole('menuitem', { name: 'Rename' }));
        await screen.findByRole('dialog');
        escape();
        await waitFor(() => expect(document.activeElement).toBe(actions));
    });

    it('opens a sheet on the panel, not on the first button in it', async () => {
        render(<ByState kind="sheet" />);
        press(screen.getByRole('button', { name: 'Edit the order' }));
        const panel = await screen.findByRole('dialog');
        await waitFor(() => expect(document.activeElement).toBe(panel));
    });

    it('goes to the search box when its cross leaves, and back to the field when the save bar leaves', async () => {
        function Page() {
            const [query, setQuery] = React.useState('ink');
            const [changed, setChanged] = React.useState(true);
            return (
                <div>
                    <SearchField label="Search the orders" value={query} onChange={setQuery} />
                    <input aria-label="Paper" />
                    <SaveBar show={changed} onDiscard={() => setChanged(false)} onSave={() => {}}>
                        One change
                    </SaveBar>
                </div>
            );
        }
        render(<Page />);
        press(screen.getByRole('button', { name: 'Clear the search' }));
        expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Search the orders' }));

        expect(document.documentElement.style.getPropertyValue('--foot-rise')).not.toBe('');
        const paper = screen.getByRole('textbox', { name: 'Paper' });
        press(paper);
        press(screen.getByRole('button', { name: 'Discard' }));
        expect(document.activeElement).toBe(paper);
        expect(document.documentElement.style.getPropertyValue('--foot-rise')).toBe('');
    });
});

describe('small things that broke', () => {
    it('keeps the recipe of a button whose slot a trigger renames', () => {
        render(
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button>Add</Button>
                </DropdownMenuTrigger>
            </DropdownMenu>,
        );
        const button = screen.getByRole('button', { name: 'Add' });
        expect(button.dataset.slot).toBe('dropdown-menu-trigger');
        expect(button.hasAttribute('data-button')).toBe(true);
    });

    it('lives through a key event without a key, as autofill sends it', () => {
        const thrown = vi.fn();
        window.addEventListener('error', thrown);
        render(<Kbd live="Escape">Esc</Kbd>);
        const event = new Event('keydown', { bubbles: true });
        window.dispatchEvent(event);
        window.removeEventListener('error', thrown);
        expect(thrown).not.toHaveBeenCalled();
    });

    it('goes to the real ends of a split pane with Home and End, and says so in one unit', () => {
        const { container } = render(
            <SplitPane defaultSize="50%" minWidth={80} maxWidth={600} label="Resize the preview">
                <div>One</div>
                <div>Two</div>
            </SplitPane>,
        );
        (container.firstChild as HTMLElement).getBoundingClientRect = () => ({ width: 800, height: 600 }) as DOMRect;
        const handle = screen.getByRole('separator', { name: 'Resize the preview' });
        fireEvent.keyDown(handle, { key: 'Home' });
        expect(handle.getAttribute('aria-valuetext')).toBe('10%');
        fireEvent.keyDown(handle, { key: 'End' });
        expect(handle.getAttribute('aria-valuetext')).toBe('75%');
        const value = (name: string) => Number(handle.getAttribute(`aria-value${name}`));
        expect(value('min')).toBeLessThanOrEqual(value('now'));
        expect(value('max')).toBeGreaterThanOrEqual(value('now'));
    });
});
