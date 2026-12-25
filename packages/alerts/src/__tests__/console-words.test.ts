import { describe, expect, it } from 'vitest';
import { channelHealth, channelTakes, reasonOf, whereItWent } from '../react/words';
import type { ChannelView, DeliveryView } from '../types';

const channel = (over: Partial<ChannelView> = {}) =>
    ({
        minSeverity: 'info',
        sources: null,
        mode: 'immediate',
        digestHour: 8,
        enabled: true,
        readable: true,
        fromEnv: false,
        failures: 0,
        lastError: null,
        lastSentAt: null,
        ...over,
    }) as ChannelView;
const delivery = (channelName: string, status: DeliveryView['status'] = 'sent') =>
    ({ channelName, status }) as DeliveryView;

describe('what the alerts console says', () => {
    it('says what a channel takes and when', () => {
        expect(channelTakes(channel())).toBe('Every alert, at once');
        expect(
            channelTakes(
                channel({ minSeverity: 'warning', sources: ['vault', 'meter'], mode: 'digest', digestHour: 7 }),
            ),
        ).toBe('Warnings and critical alerts from vault, meter, once a day at 07:00 UTC');
    });

    it('puts what stops a channel before what went well', () => {
        expect(channelHealth(channel({ enabled: false, failures: 9 })).label).toBe('Off');
        expect(channelHealth(channel({ readable: false })).tone).toBe('red');
        expect(channelHealth(channel({ failures: 3, lastError: 'no such hook' }))).toEqual({
            tone: 'red',
            label: 'Not getting through. No such hook.',
        });
        // A reason that comes as a code and in words is said once, and one failure is as red as three
        const lastError = 'no mailer configured: No mail provider is configured. Set EMAIL_RESEND_API_KEY.';
        expect(channelHealth(channel({ failures: 1, lastError }))).toEqual({
            tone: 'red',
            label: 'The last one was not sent. No mail provider is configured. Set EMAIL_RESEND_API_KEY.',
        });
        expect(channelHealth(channel())).toEqual({ tone: 'green', label: 'Nothing sent yet' });
    });

    it('ends a reason once, whatever the server sent', () => {
        expect(reasonOf('hook answered 404')).toBe('Hook answered 404.');
        expect(reasonOf('smtp: Mailbox full.')).toBe('Mailbox full.');
        // An address is not a code
        expect(reasonOf('https://example.com did not answer')).toBe('https://example.com did not answer.');
        expect(reasonOf(null)).toBe('No reason was given.');
    });

    it('names the channel an alert did not reach', () => {
        expect(whereItWent([])).toEqual({ text: 'Written down only', bad: false });
        expect(whereItWent([delivery('Ops')])).toEqual({ text: 'Ops', bad: false });
        expect(whereItWent([delivery('Ops'), delivery('Founders')])).toEqual({ text: '2 channels', bad: false });
        expect(whereItWent([delivery('Ops'), delivery('Phone', 'dead')])).toEqual({
            text: 'Not sent to Phone',
            bad: true,
        });
    });
});
