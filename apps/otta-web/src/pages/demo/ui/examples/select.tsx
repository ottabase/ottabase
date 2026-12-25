import {
    Field,
    FieldLabel,
    NativeSelect,
    NativeSelectOptGroup,
    NativeSelectOption,
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectSeparator,
    SelectTrigger,
    SelectValue,
} from '@ottabase/ui';

export default function SelectExample() {
    return (
        <div className="grid w-full max-w-xl gap-6 sm:grid-cols-2">
            <Field>
                <FieldLabel htmlFor="se-type">Typeface</FieldLabel>
                <Select defaultValue="caslon">
                    <SelectTrigger id="se-type">
                        <SelectValue placeholder="Choose a typeface" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectGroup>
                            <SelectLabel>In metal</SelectLabel>
                            <SelectItem value="caslon">Caslon</SelectItem>
                            <SelectItem value="gill">Gill Sans</SelectItem>
                            <SelectItem value="perpetua" disabled>
                                Perpetua, at the foundry
                            </SelectItem>
                        </SelectGroup>
                        <SelectSeparator />
                        <SelectGroup>
                            <SelectLabel>From a plate</SelectLabel>
                            <SelectItem value="yours">Your own file</SelectItem>
                        </SelectGroup>
                    </SelectContent>
                </Select>
            </Field>
            <Field>
                <FieldLabel htmlFor="se-size">Size</FieldLabel>
                <NativeSelect id="se-size" defaultValue="a5" wrapperClassName="w-full">
                    <NativeSelectOptGroup label="Cards">
                        <NativeSelectOption value="a6">A6, a postcard</NativeSelectOption>
                        <NativeSelectOption value="a5">A5, an invitation</NativeSelectOption>
                    </NativeSelectOptGroup>
                    <NativeSelectOptGroup label="Sheets">
                        <NativeSelectOption value="a3">A3, a small poster</NativeSelectOption>
                    </NativeSelectOptGroup>
                </NativeSelect>
            </Field>
        </div>
    );
}
