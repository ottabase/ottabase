import { Kbd, KbdGroup } from '@ottabase/ui';

const SHORTCUTS: [string, string[]][] = [
    ['Find an order', ['Ctrl', 'K']],
    ['Close whatever is open', ['Esc']],
    ['Send to the press', ['Ctrl', 'Enter']],
];

export default function KbdExample() {
    return (
        <div className="flex flex-col items-center gap-8">
            <KbdGroup className="gap-2 [&_kbd]:h-14 [&_kbd]:min-w-14 [&_kbd]:rounded-xl [&_kbd]:px-4 [&_kbd]:text-lg">
                {['i', 'n', 'k'].map((key) => (
                    <Kbd key={key} live={key}>
                        {key.toUpperCase()}
                    </Kbd>
                ))}
            </KbdGroup>
            <dl className="grid grid-cols-[auto_auto] items-center gap-x-10 gap-y-3 text-sm">
                {SHORTCUTS.map(([what, keys]) => (
                    <div key={what} className="contents">
                        <dt className="text-muted-foreground">{what}</dt>
                        <dd>
                            <KbdGroup>
                                {keys.map((key) => (
                                    <Kbd key={key}>{key}</Kbd>
                                ))}
                            </KbdGroup>
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}
