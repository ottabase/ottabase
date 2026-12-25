import { Field, FieldContent, FieldDescription, FieldLabel, Switch } from '@ottabase/ui';
import { useState } from 'react';

export default function SwitchExample() {
    const [open, setOpen] = useState(true);
    return (
        <div className="flex w-full max-w-md flex-col divide-y rounded-xl border bg-card px-5 shadow-xs">
            <Field orientation="horizontal" className="py-4">
                <FieldContent>
                    <FieldLabel htmlFor="sw-open">Take new orders</FieldLabel>
                    <FieldDescription>{open ? 'The shop is open.' : 'Visitors see a waiting list.'}</FieldDescription>
                </FieldContent>
                <Switch id="sw-open" checked={open} onCheckedChange={setOpen} />
            </Field>
            <Field orientation="horizontal" className="py-4">
                <FieldContent>
                    <FieldLabel htmlFor="sw-rush">Rush jobs</FieldLabel>
                    <FieldDescription>Two a week, at half as much again.</FieldDescription>
                </FieldContent>
                <Switch id="sw-rush" />
            </Field>
            <Field orientation="horizontal" className="py-4" data-disabled>
                <FieldContent>
                    <FieldLabel htmlFor="sw-foil">Foil</FieldLabel>
                    <FieldDescription>Needs the second press.</FieldDescription>
                </FieldContent>
                <Switch id="sw-foil" disabled />
            </Field>
        </div>
    );
}
