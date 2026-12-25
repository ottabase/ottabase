import { Field, FieldLabel, PasswordInput, passwordRequirements } from '@ottabase/ui';

const RULES = [
    ...passwordRequirements(12).filter((rule) => !rule.label.includes('lowercase')),
    { label: 'Not the shop’s name', test: (password: string) => !/fernhill/i.test(password) },
];

export default function PasswordInputExample() {
    return (
        <Field className="max-w-xs">
            <FieldLabel htmlFor="pw-new">New password</FieldLabel>
            <PasswordInput id="pw-new" autoComplete="new-password" defaultValue="Fernhill press" requirements={RULES} />
        </Field>
    );
}
