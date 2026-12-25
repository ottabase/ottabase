import {
    Field,
    FieldContent,
    FieldDescription,
    FieldLabel,
    FieldTitle,
    RadioGroup,
    RadioGroupItem,
} from '@ottabase/ui';

const WAYS = [
    { value: 'post', title: 'By post', line: 'Three days, tracked. Free over $200.' },
    { value: 'courier', title: 'By courier', line: 'Tomorrow before noon, $18.' },
    { value: 'collect', title: 'I will collect it', line: 'Any weekday, from the side door.' },
];

export default function RadioGroupExample() {
    return (
        <RadioGroup defaultValue="courier" aria-label="Delivery" className="w-full max-w-md gap-2.5">
            {WAYS.map((way) => (
                <FieldLabel key={way.value} htmlFor={`ship-${way.value}`} className="bg-card">
                    <Field orientation="horizontal">
                        <FieldContent>
                            <FieldTitle>{way.title}</FieldTitle>
                            <FieldDescription>{way.line}</FieldDescription>
                        </FieldContent>
                        <RadioGroupItem id={`ship-${way.value}`} value={way.value} />
                    </Field>
                </FieldLabel>
            ))}
        </RadioGroup>
    );
}
