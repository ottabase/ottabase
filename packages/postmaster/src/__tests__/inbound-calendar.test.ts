import { describe, expect, it } from 'vitest';
import { parseRawEmail } from '../index';

// LF line endings and one trailing newline: the parser normalizes calendar text to exactly this.
const ICS = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    'UID:sync-42@example.org',
    'SUMMARY:Weekly sync',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
].join('\n');

function attachmentPart(contentType: string, filename: string): string[] {
    return [
        '--b1',
        `Content-Type: ${contentType}; name="${filename}"`,
        `Content-Disposition: attachment; filename="${filename}"`,
        'Content-Transfer-Encoding: base64',
        '',
        btoa(ICS),
    ];
}

const RAW = [
    'From: Ada Lovelace <ada@example.org>',
    'To: support@acme.test',
    'Subject: Invitation: Weekly sync',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'You are invited.',
    ...attachmentPart('text/calendar; method=REQUEST; charset=utf-8', 'invite.ics'),
    ...attachmentPart('application/ics', 'invite-copy.ics'),
    ...attachmentPart('text/plain', 'invite.txt'),
    '--b1--',
    '',
].join('\r\n');

const expected = new TextEncoder().encode(ICS);

async function attachment(filename: string) {
    const mail = await parseRawEmail(RAW, { from: 'ada@example.org', to: 'support@acme.test' });
    const found = mail.attachments.find((entry) => entry.filename === filename);
    expect(found).toBeDefined();
    return found!;
}

describe('inbound calendar attachments', () => {
    it('keeps the bytes of a text/plain attachment (control)', async () => {
        const file = await attachment('invite.txt');
        expect(file.mimeType).toBe('text/plain');
        expect(file.content).toBeInstanceOf(ArrayBuffer);
        expect(file.size).toBe(expected.byteLength);
        expect(new Uint8Array(file.content)).toEqual(expected);
    });

    it('keeps the bytes of a text/calendar; method=REQUEST attachment', async () => {
        const file = await attachment('invite.ics');
        expect(file.mimeType).toBe('text/calendar');
        expect(file.content).toBeInstanceOf(ArrayBuffer);
        expect(file.size).toBe(expected.byteLength);
        expect(new Uint8Array(file.content)).toEqual(expected);
    });

    it('keeps the bytes of an application/ics attachment', async () => {
        const file = await attachment('invite-copy.ics');
        expect(file.mimeType).toBe('application/ics');
        expect(file.content).toBeInstanceOf(ArrayBuffer);
        expect(file.size).toBe(expected.byteLength);
        expect(new Uint8Array(file.content)).toEqual(expected);
    });
});
