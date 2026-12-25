import { describe, expect, it } from 'vitest';
import { duration, jobTypes, SCHEDULED_RUN_TYPE, successRate, queueVerdict } from '../queue-jobs';

describe('queue numbers', () => {
    it('has no success rate until a job has ended, and never rounds a failure away', () => {
        expect(successRate({ processed: 0, failed: 0 })).toBeNull();
        expect(successRate({ processed: 5, failed: 0 })).toBe('100%');
        expect(successRate({ processed: 0, failed: 2 })).toBe('0%');
        expect(successRate({ processed: 99_999, failed: 1 })).toBe('99.9%');
        expect(successRate({ processed: 3, failed: 1 })).toBe('75%');
    });

    it('lists handled types and counted ones once, failing first, and says when nothing handles one', () => {
        const rows = jobTypes({
            registeredHandlers: [
                { type: 'send-email', description: 'Mail' },
                { type: 'report', description: 'Reports' },
                { type: SCHEDULED_RUN_TYPE, description: 'One scheduled task' },
            ],
            stats: {
                byJobType: {
                    report: { dispatched: 4, processed: 3, failed: 1 },
                    [SCHEDULED_RUN_TYPE]: { dispatched: 0, processed: 0, failed: 0 },
                    gone: { dispatched: 1, processed: 1, failed: 0 },
                },
            } as never,
        });
        expect(rows.map((row) => row.type)).toEqual(['report', SCHEDULED_RUN_TYPE, 'gone', 'send-email']);
        expect(rows.find((row) => row.type === 'send-email')).toMatchObject({ processed: 0, registered: true });
        expect(rows.find((row) => row.type === 'gone')?.registered).toBe(false);
        expect(rows.find((row) => row.type === SCHEDULED_RUN_TYPE)?.registered).toBe(true);
    });

    it('says a duration in the unit a person would', () => {
        expect([duration(340), duration(2400), duration(180_000)]).toEqual(['340 ms', '2.4 s', '3 min']);
    });
});

it('queueVerdict puts a missing queue first, then what gave up', () => {
    expect(queueVerdict(false, 3)).toEqual({ title: 'No queue is bound, so no job runs', tone: 'bad' });
    expect(queueVerdict(true, 1).title).toBe('One job gave up and needs you');
    expect(queueVerdict(true, 12).title).toBe('12 jobs gave up and need you');
    expect(queueVerdict(true, 0).tone).toBe('plain');
});
