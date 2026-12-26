// @vitest-environment jsdom

import { act, fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailSent, LoginForm, RegisterForm, checkPassword } from '../components';
import { mailboxOf } from '../components/mailbox';

// Radix measures its checkbox.
globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
} as unknown as typeof ResizeObserver;

const submit = (container: HTMLElement) =>
    act(async () => {
        fireEvent.submit(container.querySelector('form') as HTMLFormElement);
    });

describe('checkPassword', () => {
    it('says what is missing, and only reaches the end when nothing is', () => {
        expect(checkPassword('abcde')).toMatchObject({
            accepted: false,
            missing: ['3 more characters', 'a capital letter', 'a number', 'a symbol'],
        });
        expect(checkPassword('Abcdef1').missing).toEqual(['1 more character', 'a symbol']);
        expect(checkPassword('Abcdefg1').progress).toBeLessThan(1);
        expect(checkPassword('Abcdefg1!').progress).toBe(1);
        expect(checkPassword('').progress).toBe(0);
    });
});

describe('mailboxOf', () => {
    it('knows the common mailboxes and stays quiet about the rest', () => {
        expect(mailboxOf('Ada@GMAIL.com')?.name).toBe('Gmail');
        expect(mailboxOf('ada@proton.me')?.name).toBe('Proton Mail');
        expect(mailboxOf('ada@example.com')).toBeNull();
        expect(mailboxOf('gmail.com')).toBeNull();
    });
});

describe('LoginForm', () => {
    function Harness({ onPassword }: { onPassword: () => void }) {
        const [error, setError] = useState<string>();
        return (
            <LoginForm
                showMagicLink
                error={error}
                onMagicLinkSend={async () => undefined}
                onCredentialsLogin={async () => {
                    onPassword();
                    setError('Email and password do not match.');
                }}
            />
        );
    }

    it('keeps the address when the method changes, and a refused password with the password', async () => {
        const onPassword = vi.fn();
        const { container } = render(<Harness onPassword={onPassword} />);
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
        fireEvent.change(container.querySelector('#password') as HTMLInputElement, { target: { value: 'wrong' } });
        await submit(container);
        expect(onPassword).toHaveBeenCalledOnce();
        expect(screen.getByText('Email and password do not match.')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Email me a sign-in link instead' }));
        expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('ada@example.com');
        expect(screen.queryByText('Email and password do not match.')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Use my password instead' }));
        expect(screen.getByText('Email and password do not match.')).toBeTruthy();
    });

    it('keeps the focus on its button while it signs in, and sends nothing twice', async () => {
        const onPassword = vi.fn(async () => undefined);
        const at = (isLoading: boolean) => <LoginForm onCredentialsLogin={onPassword} isLoading={isLoading} />;
        const { container, rerender } = render(at(false));
        const button = container.querySelector('button[type=submit]') as HTMLButtonElement;
        button.focus();
        rerender(at(true));
        expect(button.getAttribute('aria-disabled')).toBe('true');
        expect(document.activeElement).toBe(button);
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
        fireEvent.change(container.querySelector('#password') as HTMLInputElement, { target: { value: 'right' } });
        await act(async () => {
            fireEvent.click(button);
        });
        expect(onPassword).not.toHaveBeenCalled();
    });

    it('sends nothing while a field is empty', async () => {
        const onPassword = vi.fn();
        const { container } = render(<Harness onPassword={onPassword} />);
        await submit(container);
        expect(onPassword).not.toHaveBeenCalled();
        expect(screen.getByText('Enter your email address.')).toBeTruthy();
    });

    it('puts a further way in above the form, with the "or" between them', () => {
        const { container } = render(
            <LoginForm onCredentialsLogin={async () => undefined} otherWays={<a href="/sso">Company account</a>} />,
        );
        const way = screen.getByRole('link', { name: 'Company account' });
        const divider = screen.getByText('or');
        const form = container.querySelector('form') as HTMLFormElement;
        expect(way.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(divider.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('keeps the names password managers look for', () => {
        const { container } = render(<Harness onPassword={() => undefined} />);
        expect(container.querySelector('input[type=email]')?.getAttribute('autocomplete')).toMatch(/username|email/);
        expect(container.querySelector('#password')?.getAttribute('autocomplete')).toBe('current-password');
    });
});

describe('RegisterForm', () => {
    it('puts what the server refused beside its field, until that field changes', async () => {
        const onSubmit = vi.fn(async () => undefined);
        const { rerender } = render(<RegisterForm onSubmit={onSubmit} />);
        rerender(<RegisterForm onSubmit={onSubmit} fieldErrors={{ email: 'This address already has an account.' }} />);
        const email = screen.getByLabelText('Email');
        expect(email.getAttribute('aria-invalid')).toBe('true');
        expect(document.getElementById(email.getAttribute('aria-describedby') as string)?.textContent).toContain(
            'already has an account',
        );
        expect(document.activeElement).toBe(email);

        fireEvent.change(email, { target: { value: 'other@example.com' } });
        expect(screen.queryByText('This address already has an account.')).toBeNull();
    });

    it('does not send a password the server would refuse', async () => {
        const onSubmit = vi.fn(async () => undefined);
        const { container } = render(<RegisterForm onSubmit={onSubmit} />);
        const type = (id: string, value: string) =>
            fireEvent.change(container.querySelector(`#${id}`) as HTMLInputElement, { target: { value } });
        type('name', 'Ada');
        type('email', 'ada@example.com');
        type('password', 'weakweak');
        type('confirmPassword', 'weakweak');
        await submit(container);
        expect(onSubmit).not.toHaveBeenCalled();

        type('password', 'Stronger-1');
        type('confirmPassword', 'Stronger-1');
        await submit(container);
        expect(onSubmit).toHaveBeenCalledOnce();
    });
});

describe('EmailSent', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const pass = async (seconds: number) => {
        for (let second = 0; second < seconds; second += 1) {
            await act(async () => {
                await vi.advanceTimersByTimeAsync(1000);
            });
        }
    };

    it('waits out the cooldown before it offers to send again, and starts over after', async () => {
        const onResend = vi.fn(async () => undefined);
        render(<EmailSent email="ada@gmail.com" onResend={onResend} cooldownSeconds={3} />);
        expect(screen.getByRole('link', { name: 'Open Gmail' }).getAttribute('rel')).toContain('noopener');
        expect((screen.getByRole('button', { name: 'Send again in 3 s' }) as HTMLButtonElement).disabled).toBe(true);
        await pass(3);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Send it again' }));
            await vi.advanceTimersByTimeAsync(1);
        });
        expect(onResend).toHaveBeenCalledOnce();
        expect(screen.getByRole('button', { name: /Send again in/ })).toBeTruthy();
    });

    it('can be tried again at once when the send failed', async () => {
        function Failing() {
            const [error, setError] = useState<string>();
            return (
                <EmailSent
                    email="ada@example.com"
                    cooldownSeconds={1}
                    error={error}
                    onResend={async () => setError('The link was not sent.')}
                />
            );
        }
        render(<Failing />);
        await pass(1);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Send it again' }));
            await vi.advanceTimersByTimeAsync(1);
        });
        expect(screen.getByRole('alert').textContent).toBe('The link was not sent.');
        expect((screen.getByRole('button', { name: 'Send it again' }) as HTMLButtonElement).disabled).toBe(false);
    });
});
