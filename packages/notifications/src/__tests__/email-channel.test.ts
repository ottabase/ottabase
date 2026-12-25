import { describe, expect, it, vi } from 'vitest';
import { EmailChannel } from '../channels/email';

async function renderAction(actionUrl: string) {
    const send = vi.fn(async () => ({ success: true, id: 'm1' }));
    const channel = new EmailChannel({ mailer: { send } as never, from: 'noreply@example.com' });
    await channel.send({
        recipient: { userId: 'u1', email: 'u1@example.com' },
        payload: { title: 'T', message: 'M', actionUrl, actionText: 'Open' },
    });
    return (send.mock.calls[0] as unknown as [{ html: string }])[0].html;
}

describe('EmailChannel action link', () => {
    it('keeps safe absolute and relative links', async () => {
        expect(await renderAction('https://example.com/a')).toContain('href="https://example.com/a"');
        expect(await renderAction('/dashboard')).toContain('href="/dashboard"');
    });

    it('drops javascript: and protocol-relative links', async () => {
        for (const url of ['javascript:alert(1)', '//evil.com', '/\\evil.com']) {
            expect(await renderAction(url)).not.toContain('href=');
        }
    });

    it("goes out under the app's name unless it has one of its own", async () => {
        const { setEmailBrand } = await import('@ottabase/email');
        setEmailBrand({ brandName: 'Fernhill Print' });
        try {
            expect(await renderAction('/x')).toContain('Fernhill Print');
        } finally {
            setEmailBrand({});
        }
    });

    it('writes what a notification says as text, and the address in the plain part too', async () => {
        const send = vi.fn(async () => ({ success: true, id: 'm1' }));
        await new EmailChannel({ mailer: { send } as never, from: 'a@example.com', brandName: 'Letterpress' }).send({
            recipient: { userId: 'u1', email: 'u1@example.com' },
            payload: {
                title: '<b>New</b> {{title}}',
                message: '<img src=x onerror=alert(1)>',
                actionUrl: 'https://example.com/a?b=1&c=2',
                actionText: 'Open',
                metadata: { internalId: 'row-77' },
            },
        });
        const mail = (send.mock.calls[0] as unknown as [{ html: string; text: string; subject: string }])[0];
        expect(mail.html).not.toContain('<img src=x');
        expect(mail.html).toContain('&lt;b&gt;New&lt;/b&gt; {{title}}');
        expect(mail.html).toContain('>Letterpress</td>');
        expect(mail.text).toContain('Open: https://example.com/a?b=1&c=2');
        expect(mail.subject).toBe('<b>New</b> {{title}}');
        // Data for the page and the app, not for the reader
        expect(mail.html + mail.text).not.toMatch(/row-77|Metadata/);
    });
});
