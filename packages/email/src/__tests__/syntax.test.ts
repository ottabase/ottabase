// The template syntax itself. Nothing here compiles code, so what these tests see in Node is what
// a Worker mails.
import { describe, expect, it } from 'vitest';
import { renderEmail } from '../render';

const body = (source: string, variables: Record<string, unknown> = {}) =>
    renderEmail({ template: { name: 't', subject: 's', layout: '{{{body}}}', body: source }, variables }).html;

describe('email template syntax', () => {
    it('escapes {{name}} and writes {{{name}}} as it is', () => {
        const name = `<a href="https://evil.test">R&D's</a>`;
        expect(body('<p>{{name}}</p>', { name })).toBe(
            '<p>&lt;a href=&quot;https://evil.test&quot;&gt;R&amp;D&#39;s&lt;/a&gt;</p>',
        );
        expect(body('<p>{{{name}}}</p>', { name })).toBe(`<p>${name}</p>`);
    });

    it('never reads a value as template', () => {
        const value = '{{secret}} {{#if secret}}';
        expect(body('{{value}}|{{{value}}}', { value, secret: 'no' })).toBe(`${value}|${value}`);
    });

    it('takes if and else, nested, with an empty string, zero and an empty list false', () => {
        const source = '{{#if a}}A{{#if b}}B{{else}}b{{/if}}{{else}}a{{/if}}';
        expect(body(source, { a: true, b: true })).toBe('AB');
        expect(body(source, { a: true, b: false })).toBe('Ab');
        expect(body(source, { a: false, b: true })).toBe('a');
        for (const a of ['', 0, [], null, undefined]) expect(body(source, { a })).toBe('a');
    });

    it('reads own properties only', () => {
        expect(body('{{constructor}}{{user.toString}}', { user: {} })).toBe('');
    });

    it('throws on syntax it does not have, so a template never mails its own source', () => {
        for (const source of [
            '{{#each items}}x{{/each}}',
            '{{#unless a}}x{{/unless}}',
            '{{> partial}}',
            '{{format a}}',
            '{{else}}',
            '{{/if}}',
            '{{#if a}}x',
            '{{#if a}}x{{else}}y{{else}}z{{/if}}',
            '{{{#if a}}}x{{/if}}',
        ]) {
            expect(() => body(source, { a: true }), source).toThrow(/email template/i);
        }
    });

    it('escapes the HTML only: the subject and the plain text read as written', () => {
        const mail = renderEmail({
            template: 'default',
            subject: 'From {{name}}',
            variables: { name: 'R&D <Lab>', header: 'Join {{x}} & co' },
            content: { body: '<p>{{name}} &#123;ok&#125;</p>' },
        });
        expect(mail.subject).toBe('From R&D <Lab>');
        expect(mail.html).toContain('<p>R&amp;D &lt;Lab&gt; &#123;ok&#125;</p>');
        expect(mail.html).toContain('Join {{x}} &amp; co');
        expect(mail.text).toContain('R&D <Lab> {ok}');
        expect(mail.text).toContain('Join {{x}} & co');
    });

    it("reads a value in a template's own text part as typed", () => {
        const mail = renderEmail({
            template: {
                name: 't',
                subject: 's',
                layout: '{{{body}}}',
                body: '<p>b</p>',
                text: 'Hi {{name}}, {{note}}',
            },
            variables: { name: 'R&D <Lab>', note: 'use &lt;b&gt; &#0;' },
        });
        expect(mail.text).toBe('Hi R&D <Lab>, use &lt;b&gt; &#0;');
    });

    it('drops a NUL entity from the plain text', () => {
        const mail = renderEmail({ template: 'default', subject: 's', variables: { body: '<p>a&#0;b</p>' } });
        expect(mail.text).toBe('ab');
    });

    it('takes HTML in the footer variable and text in the header variable', () => {
        const mail = renderEmail({
            template: 'default',
            subject: 's',
            variables: { header: '<b>h</b>', body: '<p>b</p>', footer: '<p>f</p>' },
        });
        expect(mail.html).toMatch(/<h1 class="email-header"[^>]*>&lt;b&gt;h&lt;\/b&gt;<\/h1>/);
        expect(mail.html).toMatch(/<div class="email-footer"[^>]*><p>f<\/p><\/div>/);
    });
});
