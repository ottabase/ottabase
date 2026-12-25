import { CRON_JOB_TYPE } from '@ottabase/cron';
import { EVENT_JOB_TYPE } from '@ottabase/events';
import { packages } from '../registry';

/**
 * What each kind of job is for, in the words Admin shows. Add a line for a handler of your own; a kind without one is
 * listed by its name alone.
 */
const WORDS: Record<string, string> = {
    [EVENT_JOB_TYPE]: 'Tells webhooks and other subscribers that something happened',
    [CRON_JOB_TYPE]:
        'Runs one scheduled task. How it went is under Scheduled tasks; only a run that could not start counts here',
    'send-email': 'Sends one email',
    'process-order': "A sample: notes that an order's status changed",
    'generate-report': 'A sample: writes a report to the private bucket',
    'sync-data': 'A sample: stands in for a copy between two systems',
    'batch-task': 'A sample: what the queues demo sends',
};

/** Every kind of job this deployment can run: the app's own and those of its installed packages. */
export function queueJobKinds(): { type: string; description: string }[] {
    return Object.keys(packages.queue())
        .sort()
        .map((type) => ({ type, description: WORDS[type] ?? '' }));
}
