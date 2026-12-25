import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock('@/lib/api', () => ({ api, getErrorMessage: (error: Error) => error.message, isApiError: () => false }));
vi.mock('@/lib/auth', () => ({ useSession: () => ({ user: { email: 'me@example.com' } }) }));
vi.mock('@/components/ErrorBoundary', () => ({
    ApiErrorDisplay: ({ error }: { error: Error }) => <p role="alert">{error.message}</p>,
}));
vi.mock('@ottabase/email', () => ({ listEmailTemplates: () => ['default'] }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

import { addressesIn, AdminEmailPage, mailTone, mailVerdict } from '../EmailPage';

const show = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <AdminEmailPage />
        </QueryClientProvider>,
    );

const answer = (streams: unknown, sent: () => Promise<unknown> = async () => ({ results: [] })) =>
    api.mockImplementation((path: string) => (path === '/api/email/test' ? sent() : Promise.resolve({ streams })));

describe('AdminEmailPage', () => {
    beforeEach(() => {
        // In braces: vitest calls whatever this returns when the test ends, and mockReset returns the mock
        api.mockReset();
    });

    it('passes an object body to the API client so it is serialized exactly once', async () => {
        answer({});
        show();

        fireEvent.change(screen.getByLabelText('Recipients'), {
            target: { value: 'first@example.com, second@example.com' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Send test email' }));

        await waitFor(() =>
            expect(api).toHaveBeenCalledWith('/api/email/test', {
                method: 'POST',
                body: {
                    recipients: ['first@example.com', 'second@example.com'],
                    template: 'default',
                    subject: 'Ottabase test email',
                    provider: 'auto',
                    stream: 'transactional',
                },
            }),
        );
    });

    it('starts with the address of the person testing, and sends nothing without one', () => {
        answer({});
        show();
        const recipients = screen.getByLabelText('Recipients');
        expect(recipients).toHaveValue('me@example.com');

        fireEvent.change(recipients, { target: { value: ' ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send test email' }));
        expect(screen.getByText('Add at least one address to send it to.')).toBeInTheDocument();
        expect(api).not.toHaveBeenCalledWith('/api/email/test', expect.anything());
    });

    it('says what each address got back, and why one was not sent', async () => {
        answer({}, async () => ({
            results: [
                { email: 'a@example.com', ok: true, provider: 'resend' },
                { email: 'b@example.com', ok: false, error: 'Mailbox full' },
            ],
        }));
        show();
        fireEvent.click(screen.getByRole('button', { name: 'Send test email' }));
        expect(await screen.findByText('Handed to the provider, Resend')).toBeInTheDocument();
        expect(screen.getByText('Mailbox full')).toBeInTheDocument();
    });

    it('shows that the setup could not be read, not that nothing is set up', async () => {
        api.mockImplementation(() => Promise.reject(new Error('The server did not answer')));
        show();
        expect(await screen.findByRole('alert')).toHaveTextContent('The server did not answer');
        expect(screen.queryByText('No mail can leave yet')).toBeNull();
        expect(screen.queryByText('Not set up')).toBeNull();
        expect(screen.queryByText('No provider')).toBeNull();
        expect(screen.getByText('Not known')).toBeInTheDocument();
    });
});

it('mailVerdict says which mail gets out', () => {
    const to = (provider: string | null) => ({ provider, error: null }) as never;
    expect(mailVerdict({ transactional: to(null), bulk: to(null) })).toBe('No mail can leave yet');
    expect(mailVerdict({ transactional: to('cloudflare'), bulk: to(null) })).toBe(
        'Sign-in mail leaves, bulk mail has no way out',
    );
    expect(mailVerdict({ transactional: to('dev-trap'), bulk: to('dev-trap') })).toBe(
        'Every message is held in Dev mail',
    );
    expect(mailVerdict({ transactional: to('resend'), bulk: to('resend') })).toBe('All mail leaves through Resend');
    expect(mailVerdict({ transactional: to('cloudflare'), bulk: to('ses') })).toBe(
        'Mail leaves through Cloudflare Email Service and AWS SES',
    );
});

it('mailTone is loudest when nobody can sign in', () => {
    const to = (provider: string | null) => ({ provider, error: null }) as never;
    expect(mailTone({ transactional: to(null), bulk: to('ses') })).toBe('bad');
    expect(mailTone({ transactional: to('resend'), bulk: to(null) })).toBe('warn');
    expect(mailTone({ transactional: to('resend'), bulk: to('resend') })).toBe('plain');
});

it('addressesIn reads a pasted list', () => {
    expect(addressesIn('a@x.com; b@x.com\nc@x.com,, d@x.com ')).toEqual(['a@x.com', 'b@x.com', 'c@x.com', 'd@x.com']);
});
