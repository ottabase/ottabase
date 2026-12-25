import { Button, buttonVariants, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';

/** What each one is for, said by its own label. */
const VARIANTS = [
    { name: 'default', label: 'Send to press', use: 'The next step. One in a view.' },
    { name: 'outline', label: 'Order a proof', use: 'Any other step.' },
    { name: 'secondary', label: 'Print labels', use: 'A step beside the outline ones.' },
    { name: 'ghost', label: 'Preview', use: 'Toolbars and table rows.' },
    { name: 'link', label: 'Paper samples', use: 'Inside a sentence.' },
    { name: 'danger', label: 'Cancel order', use: 'Starts something that loses work.' },
    { name: 'destructive', label: 'Cancel it for good', use: 'Finishes it. Only inside a confirm.' },
] as const;
const SIZES = { sm: 'Small', default: 'Normal', lg: 'Large' } as const;

export default function ButtonExample({ onCode }: { onCode?: (code: string) => void }) {
    const [variant, setVariant] = useState<(typeof VARIANTS)[number]['name']>('default');
    const [size, setSize] = useState<keyof typeof SIZES>('default');
    const [icon, setIcon] = useState(true);
    const [state, setState] = useState<'ready' | 'loading' | 'disabled'>('ready');
    const chosen = VARIANTS.find((option) => option.name === variant)!;

    useEffect(() => {
        const props = [
            variant !== 'default' && ` variant="${variant}"`,
            size !== 'default' && ` size="${size}"`,
            state !== 'ready' && ` ${state}`,
        ].filter(Boolean);
        onCode?.(
            [
                `import { Button } from '@ottabase/ui';`,
                ...(icon ? [`import { Printer } from 'lucide-react';`] : []),
                '',
                `<Button${props.join('')}>`,
                ...(icon ? ['    <Printer />'] : []),
                `    ${chosen.label}`,
                '</Button>',
            ].join('\n'),
        );
    }, [variant, size, icon, state, chosen, onCode]);

    return (
        <div className="flex w-full flex-col gap-10">
            <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2 xl:grid-cols-3">
                {VARIANTS.map((option) => (
                    <li key={option.name} className="flex flex-col items-start gap-2.5">
                        <Button
                            variant={option.name}
                            size={size}
                            loading={state === 'loading'}
                            disabled={state === 'disabled'}
                            onClick={() => setVariant(option.name)}
                        >
                            {icon && <Printer />}
                            {option.label}
                        </Button>
                        <span className="text-[0.8125rem] leading-snug text-muted-foreground">
                            <span className="font-mono text-foreground">{option.name}</span>
                            <span className="block">{option.use}</span>
                        </span>
                    </li>
                ))}
                <li className="flex flex-col items-start gap-2.5">
                    <span className="flex gap-2">
                        <Button size="icon" variant="outline" aria-label="Print">
                            <Printer />
                        </Button>
                        <Button size="icon-sm" variant="ghost" aria-label="Print, small">
                            <Printer />
                        </Button>
                    </span>
                    <span className="text-[0.8125rem] leading-snug text-muted-foreground">
                        <span className="font-mono text-foreground">size=&quot;icon&quot;</span>
                        <span className="block">Give it an aria-label.</span>
                    </span>
                </li>
                <li className="flex flex-col items-start gap-2.5">
                    <a href="#button" className={buttonVariants({ variant: 'outline', size })}>
                        A link that looks like one
                    </a>
                    <span className="text-[0.8125rem] leading-snug text-muted-foreground">
                        <span className="font-mono text-foreground">buttonVariants()</span>
                        <span className="block">For what has to stay an anchor.</span>
                    </span>
                </li>
            </ul>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t pt-5 text-sm">
                <ToggleGroup
                    type="single"
                    value={state}
                    onValueChange={(value) => value && setState(value as typeof state)}
                    aria-label="State"
                >
                    <ToggleGroupItem value="ready">Ready</ToggleGroupItem>
                    <ToggleGroupItem value="loading">Loading</ToggleGroupItem>
                    <ToggleGroupItem value="disabled">Disabled</ToggleGroupItem>
                </ToggleGroup>
                <ToggleGroup
                    type="single"
                    value={size}
                    onValueChange={(value) => value && setSize(value as typeof size)}
                    aria-label="Size"
                >
                    {Object.entries(SIZES).map(([value, label]) => (
                        <ToggleGroupItem key={value} value={value}>
                            {label}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                <label className="flex items-center gap-2.5 font-medium text-muted-foreground">
                    With an icon
                    <Switch checked={icon} onCheckedChange={setIcon} />
                </label>
            </div>
        </div>
    );
}
