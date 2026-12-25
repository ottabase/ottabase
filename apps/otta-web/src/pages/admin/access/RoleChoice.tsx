import type { MemberRole } from '@/types/rbac';
import {
    cn,
    Field,
    FieldContent,
    FieldDescription,
    FieldLabel,
    FieldLegend,
    FieldSet,
    FieldTitle,
    RadioGroup,
    RadioGroupItem,
} from '@ottabase/ui';
import { useId, type ReactNode } from 'react';

export interface Choice<T extends string> {
    value: T;
    title: string;
    text?: ReactNode;
}

/** For choices of a word or two: side by side, as many in a row as the column has room for. */
export const SHORT_CHOICES = 'grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]';

/** A choice of a few where the difference between them matters: each one says what it means. */
export function ChoiceField<T extends string>({
    legend,
    hideLegend,
    choices,
    value,
    onChange,
    disabled,
    className,
}: {
    legend: string;
    /** When the heading beside it already says it. */
    hideLegend?: boolean;
    choices: Choice<T>[];
    value: T;
    onChange: (value: T) => void;
    disabled?: boolean;
    className?: string;
}) {
    const id = useId();
    return (
        <FieldSet>
            <FieldLegend variant="label" className={hideLegend ? 'sr-only' : 'mb-2.5'}>
                {legend}
            </FieldLegend>
            <RadioGroup
                value={value}
                onValueChange={(next) => onChange(next as T)}
                disabled={disabled}
                aria-label={legend}
                className={cn('gap-2', className)}
            >
                {choices.map((choice) => (
                    <FieldLabel
                        key={choice.value}
                        htmlFor={`${id}-${choice.value}`}
                        className="cursor-pointer transition duration-fast ease-theme hover:border-input has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
                    >
                        <Field orientation="horizontal">
                            <RadioGroupItem id={`${id}-${choice.value}`} value={choice.value} />
                            <FieldContent>
                                <FieldTitle>{choice.title}</FieldTitle>
                                {choice.text && <FieldDescription>{choice.text}</FieldDescription>}
                            </FieldContent>
                        </Field>
                    </FieldLabel>
                ))}
            </RadioGroup>
        </FieldSet>
    );
}

export const MEMBER_ROLES: Choice<MemberRole>[] = [
    { value: 'member', title: 'Member', text: 'On the team. Cannot change who else is.' },
    { value: 'admin', title: 'Admin', text: 'Can invite, change and remove members.' },
    {
        value: 'owner',
        title: 'Owner',
        text: 'Can do that too, and is the only one who can add or remove owners.',
    },
];

/**
 * A place on the team. It says who may manage the roster and nothing else: permissions come from roles granted with
 * `User.assignRole`, never from this.
 */
export function RoleChoice({
    value,
    onChange,
    disabled,
}: {
    value: MemberRole;
    onChange: (role: MemberRole) => void;
    disabled?: boolean;
}) {
    return (
        <ChoiceField
            legend="Place on the team"
            choices={MEMBER_ROLES}
            value={value}
            onChange={onChange}
            disabled={disabled}
        />
    );
}
