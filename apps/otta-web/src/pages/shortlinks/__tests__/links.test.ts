import { describe, expect, it } from 'vitest';
import {
    draftErrors,
    EMPTY_DRAFT,
    expiryState,
    randomCode,
    splitAddress,
    toAddress,
    toDraft,
    toPayload,
} from '../links';

describe('toAddress', () => {
    it.each([
        ['example.com/page', 'https://example.com/page'],
        ['  https://example.com/a?b=c#d ', 'https://example.com/a?b=c#d'],
        ['http://127.0.0.1:3003/blog', 'http://127.0.0.1:3003/blog'],
        ['localhost:3003/x', 'http://localhost:3003/x'],
    ])('%s', (typed, address) => expect(toAddress(typed)).toBe(address));

    it.each(['', 'summer sale', 'summer', 'mailto:ada@example.com', 'javascript:alert(1)', 'data:text/html,x'])(
        'refuses %j',
        (typed) => expect(toAddress(typed)).toBeNull(),
    );
});

describe('a draft', () => {
    it('may leave the ending out only where one is made up for it', () => {
        const draft = { ...EMPTY_DRAFT, fullUrl: 'example.com' };
        expect(draftErrors(draft, { endingRequired: false }).shortCode).toBeNull();
        expect(draftErrors(draft, { endingRequired: true }).shortCode).toContain('2 to 50');
        expect(draftErrors({ ...draft, shortCode: 'a b' }, { endingRequired: false }).shortCode).toContain('2 to 50');
        expect(draftErrors({ ...draft, fullUrl: 'nowhere' }, { endingRequired: false }).fullUrl).toContain('address');
    });

    it('goes to the API and back unchanged', () => {
        const link = {
            id: '1',
            fullUrl: 'https://example.com/a',
            shortCode: 'a1',
            type: 'tracking',
            appId: 'other-app',
            expiryDate: Date.UTC(2027, 0, 3, 18, 30),
            interstitialEnabled: false,
            interstitialSeconds: 25,
        } as never;
        const draft = toDraft(link);
        expect(draft.expiryDate).toBe('2027-01-03T18:30');
        expect(toPayload(draft, 'other-app')).toEqual({
            fullUrl: 'https://example.com/a',
            shortCode: 'a1',
            type: 'tracking',
            appId: 'other-app',
            expiryDate: '2027-01-03T18:30',
            interstitialEnabled: false,
            // Only sent for a link that waits.
            interstitialSeconds: null,
        });
        expect(toPayload({ ...draft, expiryDate: '' }).expiryDate).toBeNull();
    });
});

it('makes endings the API accepts', () => {
    for (let i = 0; i < 50; i++) expect(randomCode()).toMatch(/^[a-z0-9]{6}$/);
});

it('puts the host first', () => {
    expect(splitAddress('https://www.example.com/a?b=c')).toEqual(['example.com', '/a?b=c']);
    expect(splitAddress('https://example.com/')).toEqual(['example.com', '']);
    expect(splitAddress('not a url')).toEqual(['not a url', '']);
});

it('knows how long a link has left', () => {
    const now = Date.UTC(2026, 11, 25);
    const day = 86_400_000;
    expect([null, now - 1, now + 2 * day, now + 30 * day].map((date) => expiryState(date as never, now))).toEqual([
        'never',
        'expired',
        'soon',
        'later',
    ]);
});
