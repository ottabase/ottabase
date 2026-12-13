import { describe, expect, it, vi } from 'vitest';

// Issue #233: the parser hands some attachments over as a typed array. Real mail gives a view that
// starts at byte 0 of its own buffer, so the shapes a view may also take are given here by hand.
const parsed = vi.hoisted(() => ({ attachments: [] as unknown[] }));

vi.mock('postal-mime', () => ({
    default: class {
        async parse() {
            return { headers: [], from: { address: 'ada@example.org', name: 'Ada' }, to: [], ...parsed };
        }
    },
}));

import { parseRawEmail } from '../index';

const text = (buffer: ArrayBuffer) => new TextDecoder().decode(buffer);

async function attachmentsOf(...contents: unknown[]) {
    parsed.attachments = contents.map((content, index) => ({
        filename: `part-${index}.ics`,
        mimeType: 'text/calendar',
        disposition: 'attachment',
        content,
    }));
    const message = await parseRawEmail('ignored', { from: 'ada@example.org', to: 'support@acme.test' });
    return message.attachments;
}

describe('attachment bytes from the parser (#233)', () => {
    it('should copy only the bytes of a view that sits inside a larger buffer', async () => {
        const whole = new TextEncoder().encode('xxxxBEGIN:VCALENDARyyyy');
        const view = new Uint8Array(whole.buffer, 4, 'BEGIN:VCALENDAR'.length);

        const [attachment] = await attachmentsOf(view);

        expect(attachment.content).toBeInstanceOf(ArrayBuffer);
        expect(text(attachment.content)).toBe('BEGIN:VCALENDAR');
        expect(attachment.size).toBe(15);
        // A copy: the stored bytes do not change with the parser's buffer.
        whole.fill(0);
        expect(text(attachment.content)).toBe('BEGIN:VCALENDAR');
    });

    it('should keep the bytes of a view that is not a Uint8Array', async () => {
        const bytes = new TextEncoder().encode('..BEGIN..');
        const [attachment] = await attachmentsOf(new DataView(bytes.buffer, 2, 5));

        expect(text(attachment.content)).toBe('BEGIN');
    });

    it('should pass an ArrayBuffer through, encode text, and give no bytes for a missing part', async () => {
        const buffer = new TextEncoder().encode('raw').buffer as ArrayBuffer;
        const [fromBuffer, fromText, missing] = await attachmentsOf(buffer, 'héllo', undefined);

        expect(fromBuffer.content).toBe(buffer);
        expect(text(fromText.content)).toBe('héllo');
        expect(fromText.size).toBe(6);
        expect(missing.size).toBe(0);
    });
});
