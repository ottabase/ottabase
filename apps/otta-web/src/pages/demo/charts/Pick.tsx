import { ToggleGroup, ToggleGroupItem } from '@ottabase/ui';

/** Choices of a few, in a stage's dock. Wider than a phone, it scrolls sideways. */
export function Pick<T extends string>({
    label,
    value,
    onChange,
    options,
}: {
    label: string;
    value: T;
    onChange: (value: T) => void;
    options: Record<T, string>;
}) {
    return (
        <ToggleGroup
            type="single"
            value={value}
            onValueChange={(v) => v && onChange(v as T)}
            aria-label={label}
            className="max-w-full overflow-x-auto [scrollbar-width:none]"
        >
            {(Object.entries(options) as [T, string][]).map(([key, text]) => (
                <ToggleGroupItem key={key} value={key}>
                    {text}
                </ToggleGroupItem>
            ))}
        </ToggleGroup>
    );
}
