import {
    Button,
    Checkbox,
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldLegend,
    FieldSeparator,
    FieldSet,
    FieldTitle,
    Input,
    Label,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Switch,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { useId, useState } from 'react';

const STATES = { empty: 'Empty', filled: 'Filled', wrong: 'Wrong', locked: 'Locked', saving: 'Saving' } as const;
type State = keyof typeof STATES;

export default function FieldExample() {
    const [state, setState] = useState<State>('filled');
    return (
        <div className="flex w-full flex-col items-center gap-8">
            <ToggleGroup
                type="single"
                value={state}
                onValueChange={(value) => value && setState(value as State)}
                aria-label="State of the form"
            >
                {Object.entries(STATES).map(([value, label]) => (
                    <ToggleGroupItem key={value} value={value}>
                        {label}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
            {/* Keyed, so each state starts the fields afresh */}
            <OrderForm key={state} state={state} />
        </div>
    );
}

function OrderForm({ state }: { state: State }) {
    const id = useId();
    const wrong = state === 'wrong';
    const off = state === 'locked' || state === 'saving';
    const say = (text: string) => (state === 'empty' ? undefined : text);

    return (
        <form
            onSubmit={(event) => event.preventDefault()}
            className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-sm"
        >
            <FieldSet disabled={off}>
                <FieldLegend>Who is it for</FieldLegend>
                <FieldGroup>
                    <Field data-invalid={wrong} data-disabled={off}>
                        <FieldLabel htmlFor={`${id}-name`} required>
                            Name
                        </FieldLabel>
                        <Input
                            id={`${id}-name`}
                            placeholder="As it goes on the parcel"
                            defaultValue={say(wrong ? '' : 'Joannes Chrysostomus Wolfgangus Theophilus Mozart')}
                            aria-invalid={wrong}
                            aria-describedby={wrong ? `${id}-name-error` : undefined}
                        />
                        {wrong && (
                            <FieldError id={`${id}-name-error`}>Give a name, so the post can find them.</FieldError>
                        )}
                    </Field>
                    <Field data-invalid={wrong} data-disabled={off}>
                        <FieldLabel htmlFor={`${id}-email`} hint="for the proof">
                            Email
                        </FieldLabel>
                        <Input
                            id={`${id}-email`}
                            type="email"
                            placeholder="name@example.com"
                            defaultValue={say(wrong ? 'wolfgang@mozart' : 'wolfgang@mozart.example')}
                            aria-invalid={wrong}
                        />
                        <FieldError
                            errors={
                                wrong
                                    ? [
                                          { message: 'The part after the @ needs a dot.' },
                                          { message: 'We cannot reach it.' },
                                      ]
                                    : undefined
                            }
                        />
                    </Field>
                    <Field data-invalid={wrong} data-disabled={off}>
                        <FieldLabel htmlFor={`${id}-paper`}>Paper</FieldLabel>
                        <Select defaultValue={say('cotton')} disabled={off}>
                            <SelectTrigger id={`${id}-paper`} aria-invalid={wrong}>
                                <SelectValue placeholder="Choose a paper" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="cotton">Cotton, 600 gsm</SelectItem>
                                <SelectItem value="card">Board, 350 gsm</SelectItem>
                            </SelectContent>
                        </Select>
                        {wrong && <FieldError>Cotton is out of stock until March.</FieldError>}
                    </Field>
                    <Field data-disabled={off}>
                        <FieldLabel htmlFor={`${id}-note`}>Note for the printer</FieldLabel>
                        <Textarea
                            id={`${id}-note`}
                            autosize
                            minRows={2}
                            maxRows={5}
                            placeholder="Anything we should know"
                            defaultValue={say(
                                'The monogram sits a little low on the proof. Two millimetres up, please.',
                            )}
                        />
                        <FieldDescription>It goes on the job ticket, word for word.</FieldDescription>
                    </Field>
                    <FieldSeparator>For next time</FieldSeparator>
                    <Field orientation="horizontal" data-disabled={off}>
                        <FieldContent>
                            <FieldTitle>Keep the plate</FieldTitle>
                            <FieldDescription>We store it for a year, so a reprint costs less.</FieldDescription>
                        </FieldContent>
                        <Switch aria-label="Keep the plate" defaultChecked={state !== 'empty'} disabled={off} />
                    </Field>
                    <div className="flex items-center gap-2.5">
                        <Checkbox id={`${id}-terms`} defaultChecked={state !== 'empty' && !wrong} disabled={off} />
                        <Label htmlFor={`${id}-terms`} className="font-medium">
                            I have checked the spelling
                        </Label>
                    </div>
                    <Button type="submit" loading={state === 'saving'} disabled={state === 'locked'}>
                        Place the order
                    </Button>
                </FieldGroup>
            </FieldSet>
        </form>
    );
}
