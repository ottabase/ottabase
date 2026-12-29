/**
 * Changing the password on /security: the current one and a new one. The server signs every other session out and gives
 * this device a new one, so the person stays here.
 */
import { changePassword } from '@/lib/auth-api';
import { PasswordField, checkPassword } from '@ottabase/auth/components';
import {
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    toast,
} from '@ottabase/ui';
import { useRef, useState } from 'react';

const EMPTY = { currentPassword: '', newPassword: '', confirmPassword: '' };
type PasswordForm = typeof EMPTY;
type Problems = Partial<Record<keyof PasswordForm, string>>;

/** What keeps each field from being sent; empty when nothing does. */
export function passwordProblems(form: PasswordForm): Problems {
    const current = form.currentPassword.trim();
    const next = form.newPassword.trim();
    const problems: Problems = {};
    if (!current) problems.currentPassword = 'Enter your current password.';
    if (!next) problems.newPassword = 'Choose a new password.';
    else if (!checkPassword(next).accepted) problems.newPassword = 'This would be refused. See what is missing below.';
    else if (next === current) problems.newPassword = 'This is the one you have now. Choose another.';
    if (next && next !== form.confirmPassword.trim()) problems.confirmPassword = 'The two new passwords are different.';
    return problems;
}

/** The button and its dialog. The section around it is the page's. */
export function ChangePassword() {
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState(EMPTY);
    const [problems, setProblems] = useState<Problems>({});
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const formRef = useRef<HTMLFormElement>(null);

    const close = (next: boolean) => {
        if (saving) return;
        setOpen(next);
        if (!next) {
            setForm(EMPTY);
            setProblems({});
            setError(null);
        }
    };

    const submit = async () => {
        const found = passwordProblems(form);
        setProblems(found);
        setError(null);
        const first = Object.keys(EMPTY).find((field) => found[field as keyof PasswordForm]);
        if (first) return formRef.current?.querySelector<HTMLElement>(`#${first}`)?.focus();
        setSaving(true);
        const result = await changePassword({
            currentPassword: form.currentPassword.trim(),
            newPassword: form.newPassword.trim(),
        });
        setSaving(false);
        if (!result.success) {
            // The one refusal that is about a field belongs beside it
            if (/current password is incorrect/i.test(result.error ?? '')) {
                setProblems({ currentPassword: 'That is not your current password.' });
                formRef.current?.querySelector<HTMLElement>('#currentPassword')?.focus();
            } else setError(result.error || 'Your password was not changed. Try again.');
            return;
        }
        // The answer brought this device a new session cookie for the same person: nothing to read again
        setOpen(false);
        setForm(EMPTY);
        toast.success('Password changed', { description: 'Your other devices are signed out.' });
    };

    const field = (id: keyof PasswordForm, label: string, autoComplete: string, showStrength = false) => (
        <PasswordField
            id={id}
            name={id}
            label={label}
            autoComplete={autoComplete}
            value={form[id]}
            showStrength={showStrength}
            error={problems[id]}
            disabled={saving}
            onChange={(event) => {
                const { value } = event.target;
                setForm((prev) => ({ ...prev, [id]: value }));
                setProblems((prev) => ({ ...prev, [id]: undefined }));
            }}
        />
    );

    return (
        <>
            <Button variant="outline" size="sm" onClick={() => close(true)}>
                Change password
            </Button>
            <Dialog open={open} onOpenChange={close}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Change your password</DialogTitle>
                        <DialogDescription>
                            It signs you out on every other device and disconnects connected apps. You stay signed in
                            here.
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        ref={formRef}
                        noValidate
                        className="flex flex-col gap-5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void submit();
                        }}
                    >
                        {field('currentPassword', 'Current password', 'current-password')}
                        {field('newPassword', 'New password', 'new-password', true)}
                        {field('confirmPassword', 'New password again', 'new-password')}
                        {error && (
                            <p role="alert" className="text-sm text-destructive-text">
                                {error}
                            </p>
                        )}
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => close(false)} disabled={saving}>
                                Cancel
                            </Button>
                            <Button type="submit" loading={saving}>
                                Change password
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
