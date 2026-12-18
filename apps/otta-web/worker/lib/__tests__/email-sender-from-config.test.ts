// @vitest-environment node
// ottabase.config.ts offers `email.from` and `email.sesRegion` ("Replaces EMAIL_FROM and AWS_REGION
// env vars") and the resolved config carries them. The app's mailer must use them when the env
// vars are unset, and the env vars must still win when they are set (ENV >> config >> default,
// the rule resolveConfigWithEnv follows for every other setting).
//
// Only the config file's values and the network are stand-ins: getOttabaseConfig,
// resolveAppMailer, @ottabase/email's resolver and its SES provider are the real ones.

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../ottabase/ottabase.config', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../ottabase/ottabase.config')>();
    return {
        default: { ...actual.default, email: { from: 'hello@acme.test', sesRegion: 'eu-west-1' } },
    };
});

import { getOttabaseConfig } from '../../../ottabase/config.loader';
import { resolveAppMailer } from '../email-provider';

/** SES credentials only: no EMAIL_FROM, no AWS_REGION. */
const sesEnv = () =>
    ({ AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE', AWS_SECRET_ACCESS_KEY: 'secret-example' }) as unknown as CloudflareEnv;

function stubFetch() {
    return vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(JSON.stringify({ MessageId: 'ses-1' }), { status: 200 }));
}

/** Sends one message the way every app caller does: with the `from` the resolver returned. */
async function sendThroughAppMailer(env: CloudflareEnv, stream: 'transactional' | 'bulk' = 'transactional') {
    const fetchSpy = stubFetch();
    try {
        const { mailer, from, provider } = await resolveAppMailer(env, { stream });
        expect(provider).toBe('ses');
        await mailer!.send({ from, to: 'ana@example.com', subject: 'Hi', html: '<p>Hello</p>' });
        expect(fetchSpy).toHaveBeenCalledOnce();
        const [url, init] = fetchSpy.mock.calls[0]!;
        const body = JSON.parse(String((init as RequestInit).body)) as { FromEmailAddress: string };
        return { from, sender: body.FromEmailAddress, host: new URL(String(url)).host };
    } finally {
        fetchSpy.mockRestore();
    }
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the mail sender and SES region from ottabase.config.ts', () => {
    it('the resolved config carries the file values when the env vars are unset', () => {
        expect(getOttabaseConfig(sesEnv()).email).toEqual({ from: 'hello@acme.test', sesRegion: 'eu-west-1' });
    });

    it('transactional mail is sent from email.from, through SES in email.sesRegion', async () => {
        expect(await sendThroughAppMailer(sesEnv())).toEqual({
            from: 'hello@acme.test',
            sender: 'hello@acme.test',
            host: 'email.eu-west-1.amazonaws.com',
        });
    });

    it('bulk mail falls back to email.from too when EMAIL_BULK_FROM is unset', async () => {
        expect(await sendThroughAppMailer(sesEnv(), 'bulk')).toEqual({
            from: 'hello@acme.test',
            sender: 'hello@acme.test',
            host: 'email.eu-west-1.amazonaws.com',
        });
    });

    it('EMAIL_FROM and AWS_REGION still win over the file when they are set', async () => {
        const env = {
            ...sesEnv(),
            EMAIL_FROM: 'ops@env.test',
            AWS_REGION: 'ap-south-1',
        } as unknown as CloudflareEnv;

        expect(await sendThroughAppMailer(env)).toEqual({
            from: 'ops@env.test',
            sender: 'ops@env.test',
            host: 'email.ap-south-1.amazonaws.com',
        });
    });
});
