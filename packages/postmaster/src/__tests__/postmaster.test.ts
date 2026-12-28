import type { Mailer } from '@ottabase/email';
import { createPackageRegistry, mountPackages } from '@ottabase/kernel';
import { Router } from '@ottabase/ottarouter';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { describe, expect, it, vi } from 'vitest';
import {
    createInboundEmailHandler,
    createMemorySuppressionStore,
    createPostmasterPackage,
    createPostmasterRouter,
    createProviderEventRecorder,
    createSuppressions,
    createUnsubscribe,
    emailSuppressionsTable,
    isCloudflareEmailEvent,
    parseCloudflareEmailEvent,
    parseRawEmail,
    parseResendEvent,
    parseSesNotification,
    plusTag,
    verifyResendSignature,
    type InboundMessageLike,
} from '../index';

const RAW = [
    'From: Ada Lovelace <ada@example.org>',
    'To: support+t0k3n@acme.test',
    'Cc: ops@acme.test',
    'Subject: Login broken',
    'Message-ID: <abc@example.org>',
    'In-Reply-To: <prev@acme.test>',
    'Date: Mon, 01 Jan 2024 10:00:00 +0000',
    'Content-Type: multipart/mixed; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'It says 500 after I click sign in.',
    '--b1',
    'Content-Type: text/plain; name="log.txt"',
    'Content-Disposition: attachment; filename="log.txt"',
    'Content-Transfer-Encoding: base64',
    '',
    btoa('line one'),
    '--b1--',
    '',
].join('\r\n');

function message(raw: string, to = 'support+t0k3n@acme.test'): InboundMessageLike & { rejected: string | null } {
    const bytes = new TextEncoder().encode(raw);
    const self = {
        from: 'ada@example.org',
        to,
        rawSize: bytes.byteLength,
        headers: new Headers(),
        raw: new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(bytes);
                controller.close();
            },
        }),
        rejected: null as string | null,
        setReject(reason: string) {
            self.rejected = reason;
        },
    };
    return self;
}

describe('inbound', () => {
    it('keeps the topmost of a repeated header: the receiving server wrote it, the sender the rest', async () => {
        const raw = [
            'Authentication-Results: mx.cloudflare.net; dmarc=fail header.from=example.org',
            'From: Ada <ada@example.org>',
            'To: support@acme.test',
            'Subject: Forged',
            'Authentication-Results: mx.cloudflare.net; dmarc=pass header.from=example.org',
            '',
            'Hello',
        ].join('\r\n');
        const mail = await parseRawEmail(raw, { from: 'ada@example.org', to: 'support@acme.test' });
        expect(mail.headers['authentication-results']).toContain('dmarc=fail');
    });

    it('sets apart what the receiving server wrote: only headers above the topmost Received line', async () => {
        const raw = [
            'ARC-Authentication-Results: i=1; mx.cloudflare.net; dmarc=none',
            'Received: from sender.example by mx.cloudflare.net',
            'Authentication-Results: mx.cloudflare.net; dmarc=pass',
            'Received: from laptop by sender.example',
            'From: Ada <ada@example.org>',
            'To: support@acme.test',
            'Subject: Forged',
            '',
            'Hello',
        ].join('\r\n');
        const mail = await parseRawEmail(raw, { from: 'ada@example.org', to: 'support@acme.test' });
        expect(Object.keys(mail.edgeHeaders)).toEqual(['arc-authentication-results']);
        // The sender's own verdict is still readable as a header, but it is not the edge's.
        expect(mail.headers['authentication-results']).toContain('dmarc=pass');
        // No Received line at all: nothing can be told apart, so nothing is the edge's.
        const bare = await parseRawEmail('From: a@b.test\r\nAuthentication-Results: x; dmarc=pass\r\n\r\nHi', {
            from: 'a@b.test',
            to: 'support@acme.test',
        });
        expect(bare.edgeHeaders).toEqual({});
    });

    it('parses envelope, headers, parts, attachments and the plus tag into plain data', async () => {
        const mail = await parseRawEmail(RAW, { from: 'ada@example.org', to: 'support+t0k3n@acme.test' });
        expect(mail.from).toEqual({ address: 'ada@example.org', name: 'Ada Lovelace' });
        expect(mail.to.map((a) => a.address)).toEqual(['support+t0k3n@acme.test']);
        expect(mail.cc.map((a) => a.address)).toEqual(['ops@acme.test']);
        expect(mail.subject).toBe('Login broken');
        expect(mail.text?.trim()).toBe('It says 500 after I click sign in.');
        expect(mail.messageId).toBe('<abc@example.org>');
        expect(mail.inReplyTo).toBe('<prev@acme.test>');
        expect(mail.headers['message-id']).toBe('<abc@example.org>');
        expect(mail.attachments).toHaveLength(1);
        expect(mail.attachments[0].filename).toBe('log.txt');
        expect(new TextDecoder().decode(mail.attachments[0].content)).toBe('line one');
        expect(mail.tag).toBe('t0k3n');
        expect(plusTag('plain@acme.test')).toBeNull();
    });

    it('the Worker handler accepts listed mailboxes, hands the parsed mail over, and rejects the rest', async () => {
        const onMessage = vi.fn();
        const handler = createInboundEmailHandler<{ tag: string }>({ onMessage, accept: ['support@acme.test'] });
        const ctx = { waitUntil() {} };

        const ok = message(RAW, 'Support@acme.test');
        await handler(ok, { tag: 'env' }, ctx);
        expect(onMessage).toHaveBeenCalledTimes(1);
        expect(onMessage.mock.calls[0][0].subject).toBe('Login broken');
        expect(ok.rejected).toBeNull();

        const stranger = message(RAW, 'nobody@acme.test');
        await handler(stranger, { tag: 'env' }, ctx);
        expect(stranger.rejected).toBe('No such mailbox');
        expect(onMessage).toHaveBeenCalledTimes(1);
    });

    it('rejects oversize messages and failures in the handler, reporting the error', async () => {
        const onError = vi.fn();
        const handler = createInboundEmailHandler<Record<string, never>>({
            onMessage: () => {},
            onError,
            maxBytes: 10,
        });
        const big = message(RAW);
        await handler(big, {}, { waitUntil() {} });
        expect(big.rejected).toBe('Message could not be processed');
        expect(onError).toHaveBeenCalledWith(
            expect.objectContaining({ message: expect.stringContaining('exceeds') }),
            big,
        );

        const failing = createInboundEmailHandler<Record<string, never>>({
            onMessage: () => {
                throw new Error('db down');
            },
            onError,
        });
        const again = message(RAW);
        await failing(again, {}, { waitUntil() {} });
        expect(again.rejected).toBe('Message could not be processed');
    });
});

describe('suppressions', () => {
    it('records, checks per list (with * always applying), and guards a mailer', async () => {
        const store = createMemorySuppressionStore();
        const suppressions = createSuppressions(store);
        await suppressions.suppress('app', 'Bounced@Example.org', 'bounce', { source: 'resend' });
        await suppressions.suppress('app', 'tired@example.org', 'unsubscribe', { list: 'newsletter', source: 'link' });

        expect(await suppressions.isSuppressed('app', 'bounced@example.org')).toBe(true);
        expect(await suppressions.isSuppressed('app', 'tired@example.org')).toBe(false);
        expect(await suppressions.isSuppressed('app', 'tired@example.org', 'newsletter')).toBe(true);
        expect(await suppressions.isSuppressed('other-app', 'bounced@example.org')).toBe(false);

        const sent: unknown[] = [];
        const mailer: Mailer = {
            provider: 'fake',
            send: async (input) => (sent.push(input), { provider: 'fake', success: true }),
        };
        const guarded = suppressions.guard(mailer, 'app', 'newsletter');
        const base = { from: 'news@acme.test', subject: 'Hi', html: '<p>hi</p>' };

        expect(await guarded.send({ ...base, to: ['tired@example.org', 'Bounced@example.org'] })).toMatchObject({
            success: false,
            error: 'SUPPRESSED',
        });
        expect(sent).toHaveLength(0);
        await guarded.send({ ...base, to: ['tired@example.org', 'fresh@example.org'] });
        expect(sent[0]).toMatchObject({ to: 'fresh@example.org' });

        expect(await suppressions.unsuppress('app', 'tired@example.org', 'newsletter')).toBe(true);
        expect(await suppressions.isSuppressed('app', 'tired@example.org', 'newsletter')).toBe(false);
        expect(await suppressions.list('app')).toHaveLength(1);
    });

    it('indexes the send-time check (app, list, address) and one address across lists (app, address)', () => {
        const indexes = Object.fromEntries(
            getTableConfig(emailSuppressionsTable).indexes.map((index) => [
                index.config.name,
                {
                    unique: index.config.unique,
                    columns: index.config.columns.map((column) => (column as { name: string }).name),
                },
            ]),
        );

        expect(indexes).toEqual({
            email_suppressions_address_idx: { unique: true, columns: ['app_id', 'list', 'address'] },
            email_suppressions_app_address_idx: { unique: false, columns: ['app_id', 'address'] },
            email_suppressions_app_idx: { unique: false, columns: ['app_id', 'created_at'] },
        });
    });
});

describe('unsubscribe', () => {
    const unsubscribe = createUnsubscribe({
        secret: 'a-very-long-secret-value',
        url: 'https://app.test/api/email/hooks/unsubscribe',
        mailto: 'unsub@acme.test',
    });
    const claims = { appId: 'app', address: 'Someone@Example.org', list: 'newsletter' };

    it('mints a signed link that verifies back to its claims and refuses tampering', async () => {
        const link = await unsubscribe.link(claims);
        const token = new URL(link).searchParams.get('token')!;
        expect(await unsubscribe.verify(token)).toEqual({
            appId: 'app',
            address: 'someone@example.org',
            list: 'newsletter',
        });
        expect(await unsubscribe.verify(token.slice(0, -2) + 'xx')).toBeNull();
        expect(await unsubscribe.verify(`${token.split('.')[0]}x.${token.split('.')[1]}`)).toBeNull();
        expect(await unsubscribe.verify(null)).toBeNull();
        expect(() => createUnsubscribe({ secret: 'short', url: 'https://x' })).toThrow(/at least 16/);
    });

    it('adds RFC 8058 one-click headers to a message', async () => {
        const mail = await unsubscribe.withHeaders({ headers: { 'X-Thing': '1' } }, claims);
        expect(mail.headers['X-Thing']).toBe('1');
        expect(mail.headers['List-Unsubscribe']).toMatch(
            /^<mailto:unsub@acme.test\?subject=unsubscribe>, <https:\/\/app.test\/api\/email\/hooks\/unsubscribe\?token=/,
        );
        expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    });
});

describe('provider events', () => {
    it('normalises Resend bounces, complaints and the rest', () => {
        expect(
            parseResendEvent({
                type: 'email.bounced',
                data: { email_id: 'e1', to: ['A@x.test'], bounce: { type: 'Permanent' } },
            }),
        ).toEqual({
            provider: 'resend',
            type: 'bounce',
            raw: 'email.bounced',
            addresses: ['a@x.test'],
            bounce: 'hard',
            messageId: 'e1',
        });
        expect(
            parseResendEvent({ type: 'email.bounced', data: { to: 'a@x.test', bounce: { type: 'Transient' } } })
                ?.bounce,
        ).toBe('soft');
        expect(parseResendEvent({ type: 'email.complained', data: { to: ['a@x.test'] } })?.type).toBe('complaint');
        expect(parseResendEvent({ type: 'email.opened', data: { to: ['a@x.test'] } })?.type).toBe('other');
        expect(parseResendEvent({ nope: true })).toBeNull();
    });

    // The envelope Cloudflare Email Service puts on a queue for each event of a message it sent.
    const cloudflareEvent = (event: string, payload: Record<string, unknown> = {}) => ({
        type: `cf.email.sending.message.${event}`,
        source: { type: 'email.sending', zoneId: 'z', domain: 'acme.test' },
        payload: {
            eventId: 'e1',
            messageId: 'm1',
            sender: 'noreply@acme.test',
            recipient: 'Ada@X.test',
            terminal: true,
            ...payload,
        },
        metadata: {
            accountId: 'a',
            eventSubscriptionId: 's',
            eventSchemaVersion: 1,
            eventTimestamp: '2026-11-28T00:00:00Z',
        },
    });

    it('normalises Cloudflare Email Service events off a queue, and only a stated hard bounce is hard', () => {
        expect(
            parseCloudflareEmailEvent(cloudflareEvent('bounced', { bounce: { type: 'hard', reason: '550 5.1.1' } })),
        ).toEqual({
            provider: 'cloudflare',
            type: 'bounce',
            raw: 'cf.email.sending.message.bounced',
            addresses: ['ada@x.test'],
            bounce: 'hard',
            messageId: 'm1',
        });
        // `bounced` also fires when retries of a temporary failure run out: not a reason to suppress for good.
        expect(parseCloudflareEmailEvent(cloudflareEvent('bounced', { bounce: { type: 'soft' } }))?.bounce).toBe(
            'soft',
        );
        expect(parseCloudflareEmailEvent(cloudflareEvent('bounced'))?.bounce).toBe('soft');
        expect(parseCloudflareEmailEvent(cloudflareEvent('complained', { complaint: { type: 'abuse' } }))?.type).toBe(
            'complaint',
        );
        expect(parseCloudflareEmailEvent(cloudflareEvent('delivered'))?.type).toBe('delivered');
        for (const event of ['deferred', 'failed', 'rejected']) {
            expect(parseCloudflareEmailEvent(cloudflareEvent(event))?.type).toBe('other');
        }
        expect(parseCloudflareEmailEvent(cloudflareEvent('bounced', { recipient: undefined }))?.addresses).toEqual([]);
    });

    it('tells a Cloudflare event from a queue job of the app', () => {
        expect(isCloudflareEmailEvent(cloudflareEvent('delivered'))).toBe(true);
        for (const body of [
            { type: 'send-email', payload: {} },
            { type: 'cf.r2.object.created' },
            { type: 7 },
            null,
            'text',
        ]) {
            expect(isCloudflareEmailEvent(body)).toBe(false);
            expect(parseCloudflareEmailEvent(body)).toBeNull();
        }
    });

    it('records an event the same way whatever brought it: suppress on a hard bounce or a complaint, then tell the host', async () => {
        const suppressions = createSuppressions(createMemorySuppressionStore());
        const seen: string[] = [];
        const record = createProviderEventRecorder<unknown>({
            appId: () => 'app',
            suppressions,
            onProviderEvent: (event) => void seen.push(event.raw),
        });

        await record({}, parseCloudflareEmailEvent(cloudflareEvent('bounced', { bounce: { type: 'soft' } }))!);
        await record({}, parseCloudflareEmailEvent(cloudflareEvent('delivered'))!);
        expect(await suppressions.isSuppressed('app', 'ada@x.test', 'newsletter')).toBe(false);

        await record({}, parseCloudflareEmailEvent(cloudflareEvent('bounced', { bounce: { type: 'hard' } }))!);
        await record({}, parseCloudflareEmailEvent(cloudflareEvent('complained', { recipient: 'bo@x.test' }))!);
        // `*`: no list mails the address again, through any provider.
        expect(await suppressions.isSuppressed('app', 'ada@x.test', 'newsletter')).toBe(true);
        expect(await suppressions.isSuppressed('app', 'bo@x.test', 'anything')).toBe(true);
        expect(seen).toHaveLength(4);
    });

    it('verifies Svix signatures with the whsec secret, within the time window', async () => {
        const secret = `whsec_${btoa('0123456789abcdef0123456789abcdef')}`;
        const body = JSON.stringify({ type: 'email.delivered', data: { to: ['a@x.test'] } });
        const id = 'msg_1';
        const now = 1_700_000_000_000;
        const timestamp = String(Math.floor(now / 1000));
        const key = await crypto.subtle.importKey(
            'raw',
            Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0)),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign'],
        );
        const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
        const signature = `v1,${btoa(String.fromCharCode(...new Uint8Array(digest)))}`;
        const headers = new Headers({
            'svix-id': id,
            'svix-timestamp': timestamp,
            'svix-signature': `v1,bogus ${signature}`,
        });

        expect(await verifyResendSignature({ headers }, body, secret, now)).toBe(true);
        expect(await verifyResendSignature({ headers }, body + ' ', secret, now)).toBe(false);
        expect(await verifyResendSignature({ headers }, body, secret, now + 10 * 60_000)).toBe(false);
        expect(await verifyResendSignature({ headers: new Headers() }, body, secret, now)).toBe(false);
    });

    it('unwraps SNS envelopes for SES: subscription, bounce, complaint, delivery', () => {
        expect(
            parseSesNotification({
                Type: 'SubscriptionConfirmation',
                SubscribeURL: 'https://sns/confirm',
                TopicArn: 'arn:1',
            }),
        ).toEqual({ kind: 'subscribe', subscribeUrl: 'https://sns/confirm', topicArn: 'arn:1' });
        const bounce = parseSesNotification({
            Type: 'Notification',
            Message: JSON.stringify({
                notificationType: 'Bounce',
                bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'Gone@x.test' }] },
                mail: { messageId: 'm1' },
            }),
        });
        expect(bounce).toEqual({
            kind: 'event',
            event: {
                provider: 'ses',
                type: 'bounce',
                raw: 'Bounce',
                addresses: ['gone@x.test'],
                bounce: 'hard',
                messageId: 'm1',
            },
        });
        expect(
            parseSesNotification({
                Type: 'Notification',
                Message: JSON.stringify({
                    notificationType: 'Complaint',
                    complaint: { complainedRecipients: [{ emailAddress: 'angry@x.test' }] },
                }),
            }),
        ).toMatchObject({ kind: 'event', event: { type: 'complaint', addresses: ['angry@x.test'] } });
        expect(parseSesNotification({ Type: 'Notification', Message: 'not json' })).toEqual({
            kind: 'ignore',
            reason: 'Message is not JSON',
        });
        expect(parseSesNotification(null).kind).toBe('ignore');
    });
});

describe('routes and package', () => {
    type Env = { RESEND_WEBHOOK_SECRET?: string; UNSUB?: boolean };
    const secret = `whsec_${btoa('0123456789abcdef0123456789abcdef')}`;

    async function signed(body: string, now: number) {
        const key = await crypto.subtle.importKey(
            'raw',
            Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0)),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign'],
        );
        const timestamp = String(Math.floor(now / 1000));
        const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`id.${timestamp}.${body}`));
        return new Headers({
            'svix-id': 'id',
            'svix-timestamp': timestamp,
            'svix-signature': `v1,${btoa(String.fromCharCode(...new Uint8Array(digest)))}`,
            'content-type': 'application/json',
        });
    }

    function build() {
        const store = createMemorySuppressionStore();
        const suppressions = createSuppressions(store);
        const unsubscribe = createUnsubscribe({
            secret: 'a-very-long-secret-value',
            url: 'https://app.test/api/email/hooks/unsubscribe',
        });
        const onProviderEvent = vi.fn();
        const onUnsubscribe = vi.fn();
        const onResubscribe = vi.fn();
        const fetchImpl = vi.fn(async () => new Response('ok')) as unknown as typeof fetch;
        const pkg = createPostmasterPackage<Env>({
            appId: () => 'app',
            suppressions,
            unsubscribe: (env) => (env.UNSUB === false ? null : unsubscribe),
            resend: { webhookSecret: (env) => env.RESEND_WEBHOOK_SECRET },
            ses: { pathSecret: () => 'sesSecret' },
            onProviderEvent,
            onUnsubscribe,
            onResubscribe,
            fetchImpl,
        });
        const router = new Router<Env>();
        mountPackages(router, { packages: createPackageRegistry({ packages: [pkg] }) });
        return {
            router,
            store,
            suppressions,
            unsubscribe,
            onProviderEvent,
            onUnsubscribe,
            onResubscribe,
            fetchImpl,
            pkg,
        };
    }

    it('records a signed Resend hard bounce as a suppression and refuses bad signatures', async () => {
        const { router, suppressions, onProviderEvent } = build();
        const body = JSON.stringify({
            type: 'email.bounced',
            data: { to: ['gone@x.test'], bounce: { type: 'Permanent' } },
        });
        const env = { RESEND_WEBHOOK_SECRET: secret };
        const good = await router.handle(
            new Request('https://app.test/api/email/hooks/resend', {
                method: 'POST',
                body,
                headers: await signed(body, Date.now()),
            }),
            env,
        );
        expect(good?.status).toBe(200);
        expect(await suppressions.isSuppressed('app', 'gone@x.test')).toBe(true);
        expect(onProviderEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'bounce' }), env);

        const bad = await router.handle(
            new Request('https://app.test/api/email/hooks/resend', {
                method: 'POST',
                body,
                headers: new Headers({ 'svix-id': 'x', 'svix-timestamp': '1', 'svix-signature': 'v1,nope' }),
            }),
            env,
        );
        expect(bad?.status).toBe(401);
        expect(
            (await router.handle(new Request('https://app.test/api/email/hooks/resend', { method: 'POST', body }), {}))
                ?.status,
        ).toBe(503);
    });

    it('confirms an SNS subscription, records SES complaints, and hides the route behind the path secret', async () => {
        const { router, suppressions, fetchImpl } = build();
        const post = (path: string, body: unknown) =>
            new Request(`https://app.test/api/email/hooks${path}`, {
                method: 'POST',
                body: JSON.stringify(body),
                headers: { 'content-type': 'application/json' },
            });
        expect((await router.handle(post('/ses/wrong', { Type: 'Notification' }), {}))?.status).toBe(404);
        expect(
            (
                await router.handle(
                    post('/ses/sesSecret', {
                        Type: 'SubscriptionConfirmation',
                        SubscribeURL: 'https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription',
                    }),
                    {},
                )
            )?.status,
        ).toBe(200);
        expect(fetchImpl).toHaveBeenCalledWith('https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription', {
            redirect: 'manual',
        });
        await router.handle(
            post('/ses/sesSecret', {
                Type: 'Notification',
                Message: JSON.stringify({
                    notificationType: 'Complaint',
                    complaint: { complainedRecipients: [{ emailAddress: 'angry@x.test' }] },
                }),
            }),
            {},
        );
        expect(await suppressions.isSuppressed('app', 'angry@x.test')).toBe(true);
    });

    it('refuses SES events when nothing proves who sent them', async () => {
        const suppressions = createSuppressions(createMemorySuppressionStore());
        const fetchImpl = vi.fn(async () => new Response('ok'));
        const router = createPostmasterRouter({
            appId: () => 'app',
            suppressions,
            ses: { pathSecret: () => undefined },
            fetchImpl,
        });
        const post = (path: string, body: unknown) =>
            router.handle(new Request(`https://app.test${path}`, { method: 'POST', body: JSON.stringify(body) }), {});
        const bounce = {
            Type: 'Notification',
            Message: JSON.stringify({
                notificationType: 'Bounce',
                bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'victim@x.test' }] },
            }),
        };
        expect((await post('/ses', bounce))?.status).toBe(503);
        expect((await post('/ses/guess', bounce))?.status).toBe(503);
        expect(await suppressions.isSuppressed('app', 'victim@x.test')).toBe(false);
    });

    it('checks the signature as well as the secret, never instead of it', async () => {
        const suppressions = createSuppressions(createMemorySuppressionStore());
        const answer = vi.fn<() => Promise<boolean>>();
        const build = (secret: string | undefined) => {
            const router = createPostmasterRouter({
                appId: () => 'app',
                suppressions,
                ses: { pathSecret: () => secret, verify: answer },
            });
            return (path: string) =>
                router.handle(
                    new Request(`https://app.test${path}`, {
                        method: 'POST',
                        body: JSON.stringify({
                            Type: 'Notification',
                            Message: JSON.stringify({
                                notificationType: 'Bounce',
                                bounce: {
                                    bounceType: 'Permanent',
                                    bouncedRecipients: [{ emailAddress: 'gone@x.test' }],
                                },
                            }),
                        }),
                    }),
                    {},
                );
        };
        answer.mockResolvedValue(true);
        expect((await build(undefined)('/ses'))?.status).toBe(503);
        expect((await build('sesSecret')('/ses'))?.status).toBe(404);
        answer.mockResolvedValue(false);
        expect((await build('sesSecret')('/ses/sesSecret'))?.status).toBe(401);
        answer.mockRejectedValue(new Error('certificate unreachable'));
        await expect(build('sesSecret')('/ses/sesSecret')).rejects.toThrow('certificate unreachable');
        expect(await suppressions.isSuppressed('app', 'gone@x.test')).toBe(false);
        answer.mockResolvedValue(true);
        expect((await build('sesSecret')('/ses/sesSecret'))?.status).toBe(200);
        expect(await suppressions.isSuppressed('app', 'gone@x.test')).toBe(true);
    });

    it.each(['https://sns.us-gov-west-1.amazonaws.com/x', 'https://sns.cn-north-1.amazonaws.com.cn/x'])(
        'confirms a subscription at %s, without following a redirect',
        async (address) => {
            const { router, fetchImpl } = build();
            const response = await router.handle(
                new Request('https://app.test/api/email/hooks/ses/sesSecret', {
                    method: 'POST',
                    body: JSON.stringify({ Type: 'SubscriptionConfirmation', SubscribeURL: address }),
                }),
                {},
            );
            expect(response?.status).toBe(200);
            expect(fetchImpl).toHaveBeenCalledWith(address, { redirect: 'manual' });
        },
    );

    it.each([
        'https://evil.test/x',
        'http://sns.eu-west-1.amazonaws.com/',
        'https://sns.eu-west-1.amazonaws.com.evil.test/',
        'https://sns.s3.amazonaws.com/x',
        'https://sns.s3-us-west-2.amazonaws.com/x',
        'https://sns.amazonaws.com/x',
        'https://user:pass@sns.eu-west-1.amazonaws.com/',
        'https://sns.eu-west-1.amazonaws.com:8443/',
        'nonsense',
    ])('never visits %s to confirm a subscription', async (address) => {
        const { router, fetchImpl } = build();
        const response = await router.handle(
            new Request('https://app.test/api/email/hooks/ses/sesSecret', {
                method: 'POST',
                body: JSON.stringify({ Type: 'SubscriptionConfirmation', SubscribeURL: address }),
            }),
            {},
        );
        expect(response?.status).toBe(400);
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('opening an unsubscribe link asks, and changes nothing: a mail scanner opens every link', async () => {
        const { router, suppressions, unsubscribe } = build();
        const link = await unsubscribe.link({ appId: 'app', address: 'tired@x.test', list: '<b>news</b>' });
        const page = await (await router.handle(new Request(link), {}))!.text();
        expect(page).toContain('Stop these emails?');
        expect(page).toContain('<form method="post">');
        expect(page).toContain('t…@x.test');
        expect(page).not.toContain('tired@x.test');
        expect(page).not.toContain('<b>news');
        expect(await suppressions.isSuppressed('app', 'tired@x.test', '<b>news</b>')).toBe(false);
    });

    it('an unsubscribe POST, from the page or a one-click mail app, records the list of the token', async () => {
        const { router, suppressions, unsubscribe, onUnsubscribe } = build();
        const link = await unsubscribe.link({ appId: 'app', address: 'tired@x.test', list: 'newsletter' });
        const response = await router.handle(new Request(link, { method: 'POST' }), {});
        expect(response?.status).toBe(200);
        expect(await response?.text()).toMatch(/You are unsubscribed[\s\S]*newsletter emails/);
        expect(await suppressions.isSuppressed('app', 'tired@x.test', 'newsletter')).toBe(true);
        expect(await suppressions.isSuppressed('app', 'tired@x.test', 'other-list')).toBe(false);
        expect(onUnsubscribe).toHaveBeenCalledTimes(1);

        const foreign = await createUnsubscribe({
            secret: 'a-very-long-secret-value',
            url: 'https://app.test/api/email/hooks/unsubscribe',
        }).link({ appId: 'other', address: 'x@x.test', list: '*' });
        expect((await router.handle(new Request(foreign), {}))?.status).toBe(400);
        expect(
            (await router.handle(new Request('https://app.test/api/email/hooks/unsubscribe?token=garbage'), {}))
                ?.status,
        ).toBe(400);
        expect((await router.handle(new Request(link), { UNSUB: false }))?.status).toBe(503);
    });

    const undo = () => ({ method: 'POST', body: new URLSearchParams({ undo: '1' }) });

    it('who left by the link can take it back on the same page, also when they open it again later', async () => {
        const { router, suppressions, unsubscribe, onResubscribe } = build();
        const claims = { appId: 'app', address: 'tired@x.test', list: 'campaigns:product-news' };
        const link = await unsubscribe.link(claims);
        const oneClick = { method: 'POST', body: new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }) };
        expect(await (await router.handle(new Request(link, oneClick), {}))!.text()).toContain('name="undo"');
        const again = await (await router.handle(new Request(link), {}))!.text();
        expect(again).toMatch(/You are unsubscribed[\s\S]*no more product news emails[\s\S]*It was a mistake/);
        expect(onResubscribe).not.toHaveBeenCalled();

        const back = await (await router.handle(new Request(link, undo()), {}))!.text();
        expect(back).toMatch(/You are back on the list[\s\S]*gets product news emails again/);
        expect(await suppressions.isSuppressed('app', claims.address, claims.list)).toBe(false);
        // Pressing it twice is no error, and is told once.
        expect(await (await router.handle(new Request(link, undo()), {}))!.text()).toContain('You are back');
        expect(onResubscribe).toHaveBeenCalledTimes(1);
        expect(onResubscribe.mock.calls[0][0]).toMatchObject({ address: claims.address, list: claims.list });
    });

    it('the way back lifts nothing but what the link did', async () => {
        const { router, suppressions, unsubscribe, onResubscribe } = build();
        const listed = async (address: string, reason: 'unsubscribe' | 'bounce', list: string, source: string) => {
            await suppressions.suppress('app', address, reason, { list, source });
            return unsubscribe.link({ appId: 'app', address, list: 'news' });
        };
        const links = [
            await listed('bounced@x.test', 'bounce', '*', 'resend'),
            await listed('taken-off@x.test', 'unsubscribe', 'news', 'manual'),
        ];
        // They left by the link and the address bounced: neither goes.
        const both = await listed('both@x.test', 'unsubscribe', 'news', 'link');
        await suppressions.suppress('app', 'both@x.test', 'bounce', { source: 'resend' });
        for (const link of [...links, both]) {
            const page = await (await router.handle(new Request(link, undo()), {}))!.text();
            expect(page).toContain('This page cannot put you back');
        }
        expect(await suppressions.list('app')).toHaveLength(4);
        expect(await (await router.handle(new Request(links[1]), {}))!.text()).not.toContain('name="undo"');
        expect((await router.handle(new Request(`${both}x`, undo()), {}))?.status).toBe(400);
        expect(onResubscribe).not.toHaveBeenCalled();
    });

    it('is a kernel package with its table, model and policy', () => {
        const { pkg } = build();
        expect(Object.keys(pkg.tables!)).toEqual(['emailSuppressionsTable']);
        expect(pkg.policies?.[0].model).toBe('email_suppressions');
        expect(pkg.env?.optional?.map((k) => (typeof k === 'string' ? k : k.key))).toContain(
            'EMAIL_RESEND_WEBHOOK_SECRET',
        );
    });
});
