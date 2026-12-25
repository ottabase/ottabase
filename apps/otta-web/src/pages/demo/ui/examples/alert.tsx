import { Alert, AlertDescription, AlertTitle, Button, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { CircleCheck, CircleX, Info, LockKeyhole, TriangleAlert } from 'lucide-react';
import { useState } from 'react';

const ALERTS = {
    info: { icon: Info, title: 'The press is warming up', text: 'Jobs sent before nine wait in line until then.' },
    success: { icon: CircleCheck, title: 'The proof is approved', text: 'Marie signed it off this morning.' },
    warning: {
        icon: TriangleAlert,
        title: 'Cotton is running low',
        text: 'Forty sheets are left. The next delivery is on Thursday, so orders after that one will wait for it.',
    },
    destructive: {
        icon: CircleX,
        title: 'The payment did not go through',
        text: 'The card was refused. Nothing was charged.',
    },
    smoke: { icon: LockKeyhole, title: 'Foil is switched off', text: 'It comes back with the second press.' },
} as const;

export default function AlertExample() {
    const [variant, setVariant] = useState<keyof typeof ALERTS>('warning');
    const { icon: Icon, title, text } = ALERTS[variant];
    return (
        <div className="flex w-full max-w-xl flex-col items-center gap-8">
            <ToggleGroup
                type="single"
                value={variant}
                onValueChange={(value) => value && setVariant(value as typeof variant)}
                aria-label="Kind of alert"
                className="max-w-full overflow-x-auto"
            >
                {Object.keys(ALERTS).map((name) => (
                    <ToggleGroupItem key={name} value={name} className="font-mono text-xs">
                        {name}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
            <div className="flex min-h-36 w-full flex-col gap-3">
                <Alert variant={variant}>
                    <Icon />
                    <AlertTitle>{title}</AlertTitle>
                    <AlertDescription>
                        <p>{text}</p>
                        {variant === 'destructive' && (
                            <Button variant="outline" size="sm" className="mt-2">
                                Try another card
                            </Button>
                        )}
                    </AlertDescription>
                </Alert>
                <Alert variant={variant}>
                    <Icon />
                    <AlertTitle>{title}</AlertTitle>
                </Alert>
            </div>
        </div>
    );
}
