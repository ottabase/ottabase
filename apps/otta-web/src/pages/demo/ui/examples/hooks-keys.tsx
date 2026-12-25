import {
    Button,
    Input,
    isEditableTarget,
    Kbd,
    KbdGroup,
    parseShortcut,
    useClickOutside,
    useClipboard,
    useHotkeys,
} from '@ottabase/ui';
import { useEffect, useRef, useState } from 'react';

const isSave = parseShortcut('mod+shift+s');

export default function KeysExample() {
    const [times, setTimes] = useState(0);
    const [open, setOpen] = useState(false);
    const [last, setLast] = useState('nothing yet');
    const panel = useRef<HTMLDivElement>(null);
    const { copy, copied } = useClipboard();

    useHotkeys([['mod+j', () => setTimes((count) => count + 1)]]);
    useClickOutside(panel, () => setOpen(false), open);
    useEffect(() => {
        // The same matching, by hand
        const listen = (event: KeyboardEvent) => {
            if (isSave(event)) setLast('Ctrl, Shift and S');
            else setLast(isEditableTarget(event.target) ? `${event.key}, in a field` : event.key);
        };
        window.addEventListener('keydown', listen);
        return () => window.removeEventListener('keydown', listen);
    }, []);

    return (
        <dl className="w-full max-w-2xl divide-y text-sm [&>div]:grid [&>div]:min-h-14 [&>div]:items-center [&>div]:gap-3 [&>div]:py-3.5 sm:[&>div]:py-2 sm:[&>div]:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
                <dt className="font-mono text-[0.8125rem]">useHotkeys</dt>
                <dd className="flex items-center gap-3">
                    <KbdGroup>
                        <Kbd live="Control">Ctrl</Kbd>
                        <Kbd live="j">J</Kbd>
                    </KbdGroup>
                    <span className="tabular-nums text-muted-foreground">pressed {times} times</span>
                </dd>
            </div>
            <div>
                <dt className="font-mono text-[0.8125rem]">isEditableTarget</dt>
                <dd className="flex items-center gap-3">
                    <Input
                        aria-label="Type here"
                        placeholder="Type here, then outside"
                        className="max-w-36 sm:max-w-52"
                    />
                    <span className="truncate text-muted-foreground">{last}</span>
                </dd>
            </div>
            <div ref={panel}>
                <dt className="font-mono text-[0.8125rem]">useClickOutside</dt>
                <dd className="flex items-center gap-3">
                    <Button variant="outline" size="sm" aria-pressed={open} onClick={() => setOpen(!open)}>
                        {open ? 'Open' : 'Closed'}
                    </Button>
                    {open && <span className="text-muted-foreground">Now press anywhere else</span>}
                </dd>
            </div>
            <div>
                <dt className="font-mono text-[0.8125rem]">useClipboard</dt>
                <dd>
                    <Button variant="outline" size="sm" onClick={() => copy('FH-1042')}>
                        {copied ? 'Copied' : 'Copy FH-1042'}
                    </Button>
                </dd>
            </div>
        </dl>
    );
}
