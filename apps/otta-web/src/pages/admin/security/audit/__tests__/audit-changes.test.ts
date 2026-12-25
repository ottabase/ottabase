import type { AuditLogRecord } from '@/types/rbac';
import { describe, expect, it, vi } from 'vitest';
import { byDay, changesAsBeforeAfter, entryDetail, parseObject } from '../audit-entries';

describe('changesAsBeforeAfter', () => {
    it('splits { field: { from, to } } into before/after records, partial pairs included', () => {
        expect(
            changesAsBeforeAfter({
                name: { from: 'Old', to: 'New' },
                role: { to: 'admin' },
                plan: { from: 'pro' },
            }),
        ).toEqual({ before: { name: 'Old', plan: 'pro' }, after: { name: 'New', role: 'admin' } });
    });

    it('returns null for any other shape, which then shows as JSON', () => {
        expect(changesAsBeforeAfter({ created: { id: 1, name: 'x' } })).toBeNull();
        expect(changesAsBeforeAfter({ request: 'raw' })).toBeNull();
        expect(changesAsBeforeAfter({ tags: ['a'] })).toBeNull();
        expect(changesAsBeforeAfter({})).toBeNull();
    });
});

describe('entryDetail of a recorded request', () => {
    const detail = (entry: Partial<AuditLogRecord>) =>
        entryDetail({ error_message: null, changes: null, metadata: null, status: 'success', ...entry });

    it('says what was sent, else which fields were, and why a refusal was refused', () => {
        expect(detail({ changes: '{"email":{"to":"ana@example.com"},"role":{"to":"member"}}' })).toBe(
            'ana@example.com, member',
        );
        // The address the row already starts with is not said twice
        expect(detail({ user_email: 'ana@example.com', changes: '{"email":{"to":"ana@example.com"}}' })).toBe('');
        expect(detail({ metadata: '{"method":"PATCH","path":"/x","status":200,"fields":["name","plan"]}' })).toBe(
            'name, plan',
        );
        expect(detail({ status: 'failure', metadata: '{"status":403,"fields":["name"]}' })).toBe('Not allowed to');
        expect(detail({ status: 'error', metadata: '{"status":500}' })).toBe('The server failed with 500');
        expect(detail({ metadata: '{"status":302,"fields":["csrfToken"]}' })).toBe('');
        // A refused sign-in: not a list of the form's fields
        expect(
            detail({
                status: 'failure',
                user_email: 'ana@example.com',
                changes: '{"email":{"to":"ana@example.com"}}',
                metadata: '{"status":401,"fields":["email","password"]}',
            }),
        ).toBe('');
    });
});

describe('entryDetail', () => {
    const detail = (entry: Partial<AuditLogRecord>) =>
        entryDetail({ error_message: null, changes: null, metadata: null, ...entry });

    it('says the error first, then what changed, then what the row knows about itself', () => {
        expect(detail({ error_message: 'Wrong password', metadata: '{"reason":"x"}' })).toBe('Wrong password');
        expect(detail({ changes: '{"status":{"from":"active","to":"suspended"}}' })).toBe(
            'status: active to suspended',
        );
        expect(detail({ changes: '{"role":{"to":"admin"}}' })).toBe('role: admin');
        expect(detail({ changes: '{"title":{"from":"a","to":"b"},"slug":{"from":"a","to":"b"}}' })).toBe('title, slug');
        expect(detail({ metadata: '{"model":"posts","reason":"cross-tenant read refused"}' })).toBe(
            'cross-tenant read refused',
        );
        expect(detail({ metadata: '{"method":"PUT"}' })).toBe('');
    });

    it('names the field and not its value when the value is long', () => {
        const long = 'a line that would not fit beside the sentence';
        expect(detail({ changes: JSON.stringify({ excerpt: { from: long, to: 'b' } }) })).toBe('excerpt');
    });

    it('treats broken JSON as nothing to show', () => {
        expect(parseObject('{oops')).toBeNull();
        expect(parseObject('[1]')).toBeNull();
        expect(detail({ changes: '{oops' })).toBe('');
    });
});

describe('byDay', () => {
    it('gathers rows under today, yesterday and the date, keeping their order', () => {
        const now = Date.UTC(2026, 11, 25, 12);
        const at = (hoursAgo: number, id: string) =>
            ({
                id,
                action: 'login',
                resource_type: 'auth',
                status: 'success',
                created_at: now - hoursAgo * 3_600_000,
            }) as unknown as AuditLogRecord;
        const days = byDay([at(1, 'a'), at(2, 'b'), at(24, 'c'), at(72, 'd')], now);
        expect(days.map((day) => day.entries.map((entry) => entry.id))).toEqual([['a', 'b'], ['c'], ['d']]);
        expect(days.slice(0, 2).map((day) => day.day)).toEqual(['Today', 'Yesterday']);
        // Neighbours that read the same are one line, never across two days
        expect(days.map((day) => day.runs.map((run) => run.times))).toEqual([[2], [1], [1]]);
    });

    it('measures a day from midnight to midnight where the person is, the long and the short one too', () => {
        const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
            timeZone: 'Europe/London',
        } as Intl.ResolvedDateTimeFormatOptions);
        const hours = (at: number) => {
            const [day] = byDay([
                { action: 'login', resource_type: 'auth', status: 'success', created_at: at } as AuditLogRecord,
            ]);
            return [new Date(day.from).toISOString(), (day.to - day.from) / 3_600_000];
        };
        expect(hours(Date.UTC(2026, 6, 10, 23, 30))).toEqual(['2026-07-10T23:00:00.000Z', 24]);
        expect(hours(Date.UTC(2026, 9, 25, 12))).toEqual(['2026-10-24T23:00:00.000Z', 25]);
        expect(hours(Date.UTC(2026, 2, 29, 12))).toEqual(['2026-03-29T00:00:00.000Z', 23]);
        zone.mockRestore();
    });
});
