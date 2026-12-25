import { afterEach, describe, expect, it } from 'vitest';
import { renderEmail, setEmailBrand } from '../render';
import { registerEmailTemplate } from '../templates';

// The two mails everybody gets, written the way the auth routes write them.
const verify = {
    template: 'default',
    subject: 'Verify your email',
    content: {
        header: 'Verify your email',
        body: `<p>Please verify your email to activate your account.</p>
<p><a href="https://app.example.com/verify-email?token=abc&amp;email=ada%40example.com">Verify email</a></p>
<p>If you did not create this account, you can ignore this email.</p>`,
        footer: '<p>This link expires in 24 hours.</p>',
    },
};
const reset = {
    template: 'default',
    subject: 'Reset your password',
    content: {
        header: 'Reset your password',
        body: `<p>We received a request to reset your password.</p>
<p><a href="https://app.example.com/reset-password?token=xyz">Reset password</a></p>
<p>If you did not request a password reset, you can ignore this email.</p>`,
        footer: '<p>This link expires in 60 minutes.</p>',
    },
};

describe('the plain-text part', () => {
    it('of a verify mail is the whole mail: its paragraphs apart and the address to open', () => {
        expect(renderEmail(verify).text).toBe(
            [
                'Verify your email',
                'Please verify your email to activate your account.',
                'Verify email: https://app.example.com/verify-email?token=abc&email=ada%40example.com',
                'If you did not create this account, you can ignore this email.',
                'This link expires in 24 hours.',
            ].join('\n\n'),
        );
    });

    it('of a reset mail keeps its address too', () => {
        expect(renderEmail(reset).text).toContain(
            '\n\nReset password: https://app.example.com/reset-password?token=xyz\n\n',
        );
    });

    it('writes an address once, a mail address bare, and no address nobody could open', () => {
        const text = (body: string) => renderEmail({ template: 'default', subject: 's', content: { body } }).text;
        expect(text('<p>See <a href="https://x.test/a">https://x.test/a</a>.</p>')).toBe('See https://x.test/a.');
        expect(text('<p>Write to <a href="mailto:ada@x.test">Ada</a></p>')).toBe('Write to Ada: ada@x.test');
        expect(text('<p><a href="javascript:alert(1)">Click</a> <a href="#top">up</a></p>')).toBe('Click up');
    });

    it('keeps lists, line breaks and pictures as words', () => {
        const { text } = renderEmail({
            template: 'default',
            subject: 's',
            content: {
                body: '<p>One<br />two</p><ul><li>first</li><li>second</li></ul><img src="x.png" alt="A chart" /><style>p { color: red }</style>',
            },
        });
        expect(text).toBe('One\ntwo\n\n- first\n- second\n\nA chart');
    });

    it('leaves the lines of a template’s own text where they were typed', () => {
        registerEmailTemplate({ name: 'typed', subject: 's', body: '<p>x</p>', text: 'Hello {{name}},\n\nLine two.' });
        expect(renderEmail({ template: 'typed', variables: { name: '<Ada>' } }).text).toBe('Hello <Ada>,\n\nLine two.');
    });
});

describe('the button', () => {
    it('is drawn from the first paragraph that is only a link, in a cell every client colors', () => {
        const { html } = renderEmail(verify);
        const button = /<table role="presentation" class="email-button"[\s\S]*?<\/table>/.exec(html)![0];
        expect(button).toContain('bgcolor="#0c7951"');
        expect(button).toContain('mso-padding-alt');
        expect(button).toContain('href="https://app.example.com/verify-email?token=abc&amp;email=ada%40example.com"');
        expect(button).toContain('>Verify email</a>');
        expect(html).not.toContain('<p><a href=');
    });

    it('is one: a second link and a link within a sentence stay links', () => {
        const { html } = renderEmail({
            template: 'default',
            subject: 's',
            content: {
                body: '<p>Or <a href="https://x.test/0">this</a></p><p><a href="https://x.test/1">Do it</a></p><p><a href="https://x.test/2">Later</a></p>',
            },
        });
        expect(html.split('class="email-button"')).toHaveLength(2);
        expect(html).toContain('<p>Or <a href="https://x.test/0">this</a></p>');
        expect(html).toContain('<p><a href="https://x.test/2">Later</a></p>');
    });

    it('is left alone in a layout that has not said how to draw one', () => {
        registerEmailTemplate({ name: 'own-layout', subject: 's', layout: '<div>{{{body}}}</div>' });
        const body = '<p><a href="https://x.test">Go</a></p>';
        expect(renderEmail({ template: 'own-layout', content: { body } }).html).toBe(`<div>${body}</div>`);
    });
});

describe('the brand', () => {
    const mail = (variables: Record<string, unknown>) => renderEmail({ ...verify, variables }).html;

    it('comes in as variables: name, logo and color', () => {
        const html = mail({ brandName: 'Letterpress & Co', primaryColorHex: '#6b21a8' });
        expect(html).toContain('>Letterpress &amp; Co</td>');
        expect(html).toContain('background:#6b21a8');
        expect(mail({ brandName: 'Letterpress', logoUrl: 'https://x.test/logo.png' })).toMatch(
            /<img src="https:\/\/x\.test\/logo\.png" alt="Letterpress"/,
        );
        expect(mail({ appName: 'My app' })).toContain('>My app</td>');
    });

    describe('set once for the app', () => {
        afterEach(() => setEmailBrand({}));

        it('is on every mail, and gives way to what a mail says itself', () => {
            setEmailBrand({ brandName: 'My app', primaryColorHex: '#6b21a8' });
            expect(mail({})).toContain('>My app</td>');
            expect(mail({})).toContain('background:#6b21a8');
            expect(mail({ brandName: 'Letterpress' })).toContain('>Letterpress</td>');
            const named = mail({ appName: 'Other app' });
            expect(named).toContain('>Other app</td>');
            expect(named).not.toContain('>My app</td>');
        });
    });

    it('puts ink on the button that can be read on its color', () => {
        const ink = (hex: string) =>
            /class="email-button"[\s\S]*?;color:(#[0-9a-f]+)/.exec(mail({ primaryColorHex: hex }))![1];
        expect(ink('#0c7951')).toBe('#ffffff');
        expect(ink('#facc15')).toBe('#0c1713');
        expect(ink('#ff0')).toBe('#0c1713');
    });

    it('ignores a color that is not one, so nothing else can get into a style', () => {
        const html = mail({ primaryColorHex: 'red;background:url(https://evil.test/x)' });
        expect(html).not.toContain('evil.test');
        expect(html).toContain('background:#0c7951');
    });
});

describe('the preheader', () => {
    const hidden = (html: string) => /<div style="display:none[^>]*>([^&]*)/.exec(html)?.[1];

    it('is the opening of the body, so the inbox does not say the heading twice', () => {
        expect(hidden(renderEmail(verify).html)).toBe(
            'Please verify your email to activate your account. If you did not create this account, you can ignore this email.',
        );
    });

    it('can be written by the template or the mail, as text', () => {
        const { html } = renderEmail({
            ...verify,
            variables: { name: '<b>Ada</b>' },
            content: { ...verify.content, preheader: 'One click, {{name}}' },
        });
        expect(html).toContain('One click, &lt;b&gt;Ada&lt;/b&gt;');
    });

    it('is cut at a word when the body runs on, and left out when asked', () => {
        const long = renderEmail({
            template: 'default',
            subject: 's',
            content: { body: `<p>${'word '.repeat(80)}</p>` },
        });
        expect(hidden(long.html)!.length).toBeLessThanOrEqual(140);
        expect(hidden(long.html)).toMatch(/word…$/);
        expect(renderEmail({ ...verify, content: { ...verify.content, preheader: '' } }).html).not.toContain(
            'mso-hide:all',
        );
    });
});
