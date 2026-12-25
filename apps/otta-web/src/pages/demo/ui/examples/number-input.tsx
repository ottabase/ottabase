import { Field, FieldDescription, FieldLabel, NumberInput, RollingNumber } from '@ottabase/ui';
import { useState } from 'react';

export default function NumberInputExample() {
    const [sheets, setSheets] = useState<number | null>(1250);
    const [price, setPrice] = useState<number | null>(2.45);
    const [discount, setDiscount] = useState<number | null>(5);
    const total = (sheets ?? 0) * (price ?? 0) * (1 - (discount ?? 0) / 100);
    return (
        <div className="flex w-full max-w-2xl flex-col gap-8">
            <div className="grid items-start gap-5 sm:grid-cols-3">
                <Field>
                    <FieldLabel htmlFor="ni-sheets">Sheets</FieldLabel>
                    <NumberInput
                        id="ni-sheets"
                        value={sheets}
                        onChange={setSheets}
                        min={0}
                        max={50_000}
                        step={50}
                        decimalScale={0}
                        thousandSeparator
                    />
                    <FieldDescription>In fifties</FieldDescription>
                </Field>
                <Field>
                    <FieldLabel htmlFor="ni-price">Each</FieldLabel>
                    <NumberInput
                        id="ni-price"
                        value={price}
                        onChange={setPrice}
                        min={0}
                        step={0.05}
                        decimalScale={2}
                        fixedDecimals
                        prefix="$"
                    />
                </Field>
                <Field>
                    <FieldLabel htmlFor="ni-off">Off</FieldLabel>
                    <NumberInput
                        id="ni-off"
                        value={discount}
                        onChange={setDiscount}
                        min={0}
                        max={40}
                        suffix="%"
                        hideControls
                    />
                    <FieldDescription>Forty at most</FieldDescription>
                </Field>
            </div>
            <p className="flex items-baseline justify-between border-t pt-4">
                <span className="text-sm text-muted-foreground">The run comes to</span>
                <span className="font-heading text-3xl font-semibold tracking-[-0.03em]">
                    <RollingNumber value={total.toLocaleString('en-US', { style: 'currency', currency: 'USD' })} />
                </span>
            </p>
        </div>
    );
}
