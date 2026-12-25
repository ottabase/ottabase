import { describe, expect, it } from 'vitest';
import { AUDITED } from '../../worker/lib/audit-trail';
import {
    EVENT_GROUPS,
    eventFromKey,
    eventKey,
    labelOf,
    otherEvents,
} from '../../src/pages/admin/security/audit/audit-events';

const EVENTS = EVENT_GROUPS.flatMap((group) => group.events);
const KEYS = EVENTS.map(eventKey);

describe('the events the audit log can be filtered by', () => {
    it('offers every request the Worker records', () => {
        const missing = AUDITED.map((rule) => ({ action: rule.action, entityType: rule.resource }))
            .map(eventKey)
            .filter((key) => !KEYS.includes(key));
        expect([...new Set(missing)]).toEqual([]);
    });

    it('offers each once, under a label no other has', () => {
        expect(new Set(KEYS).size).toBe(KEYS.length);
        expect(new Set(EVENTS.map((event) => event.label)).size).toBe(EVENTS.length);
    });

    it('speaks in the words of the rows', () => {
        expect(labelOf({ action: 'invite', entityType: 'organization_member' })).toBe('Invited a member');
        expect(labelOf({ entityType: 'webhook' })).toBe('Any change to webhooks');
        expect(labelOf({ action: 'update', entityType: 'posts' })).toBe('Changed posts');
    });

    it('goes to a select value and back', () => {
        for (const event of [{ action: 'login', entityType: 'auth' }, { action: 'x' }, { entityType: 'y' }]) {
            expect(eventFromKey(eventKey(event))).toEqual(event);
        }
    });

    it('adds what the loaded rows hold beyond the list, and keeps a filter that came by link', () => {
        const row = (action: string, resource_type: string) => ({ action, resource_type });
        const others = otherEvents(
            [
                row('update', 'posts'),
                row('update', 'posts'),
                row('login', 'auth'),
                row('brand.kit.update', 'brand'),
                row('security_violation', 'rls_security'),
            ],
            { entityType: 'invoices' },
        );
        expect(others.map(eventKey)).toEqual(['|invoices', 'update|posts']);
    });
});
