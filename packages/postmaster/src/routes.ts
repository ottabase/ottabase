import { Router } from '@ottabase/ottarouter';
import { errorResponse } from '@ottabase/utils/http-errors';
import { timingSafeEqual } from '@ottabase/utils/hmac-signature';
import { jsonResponse } from '@ottabase/utils/http-response';
import type { Suppressions } from './suppression';
import type { Awaitable, ProviderEvent, SuppressionEntry } from './types';
import type { Unsubscribe } from './unsubscribe';
import { unsubscribePage } from './unsubscribe-page';
import { parseResendEvent, verifyResendSignature } from './webhooks/resend';
import { parseSesNotification } from './webhooks/ses';

export interface PostmasterHooks<Env> {
    /** A bounce, complaint or delivery arrived from a provider (after suppression was recorded). */
    onProviderEvent?: (event: ProviderEvent, env: Env) => Awaitable<void>;
    /** Someone used an unsubscribe link. */
    onUnsubscribe?: (entry: SuppressionEntry, env: Env) => Awaitable<void>;
    /** They took that back on the page the link opens; `entry` is the one that was lifted. */
    onResubscribe?: (entry: SuppressionEntry, env: Env) => Awaitable<void>;
}

export interface PostmasterRouterOptions<Env> extends PostmasterHooks<Env> {
    appId: (env: Env) => string;
    suppressions: Suppressions;
    /** Static, or resolved per request from env (secret and public URL live there); `null` answers 503. */
    unsubscribe?: Unsubscribe | ((env: Env) => Unsubscribe | null);
    /** Resend webhook signing secret (`whsec_…`). Without it the Resend route is not mounted. */
    resend?: { webhookSecret: (env: Env) => string | undefined };
    /**
     * SES via SNS. `pathSecret` is the last part of the address SNS is told; without it the route says 503, because
     * anybody could report any address as dead. `verify` checks the SNS signature as well (the host fetches SNS's
     * certificate). It does not replace the secret: a good signature says Amazon sent it, not that the topic is yours.
     */
    ses?: {
        pathSecret: (env: Env) => string | undefined;
        verify?: (body: unknown, request: Request) => Awaitable<boolean>;
    };
    /** Confirm an SNS subscription by visiting its URL. Default `fetch`. */
    fetchImpl?: typeof fetch;
}

export interface ProviderEventRecorderOptions<Env> {
    appId: (env: Env) => string;
    suppressions: Suppressions;
    onProviderEvent?: PostmasterHooks<Env>['onProviderEvent'];
}

/**
 * What every provider event goes through, however it arrived (a Resend or SES webhook, a
 * Cloudflare Email Service event off a queue): a hard bounce or a complaint becomes a `*`
 * suppression, so no list mails that address again whichever provider would carry it, and the
 * event is handed to the host.
 */
export function createProviderEventRecorder<Env>(
    options: ProviderEventRecorderOptions<Env>,
): (env: Env, event: ProviderEvent) => Promise<void> {
    return async (env, event) => {
        const appId = options.appId(env);
        if (event.type === 'complaint' || (event.type === 'bounce' && event.bounce === 'hard')) {
            for (const address of event.addresses) {
                await options.suppressions.suppress(
                    appId,
                    address,
                    event.type === 'complaint' ? 'complaint' : 'bounce',
                    {
                        source: event.provider,
                    },
                );
            }
        }
        await options.onProviderEvent?.(event, env);
    };
}

/** The body names the address to visit, so only Amazon's own SNS hosts are. */
function isSnsAddress(address: string): boolean {
    try {
        const url = new URL(address);
        return (
            url.protocol === 'https:' &&
            !url.username &&
            !url.password &&
            // A region, so that a storage bucket named `sns` does not pass
            /^sns\.[a-z]{2}(-[a-z]+)+-\d+\.amazonaws\.com(\.cn)?$/.test(url.host)
        );
    } catch {
        return false;
    }
}

/**
 * `POST /resend` and `POST /ses/:secret?` record hard bounces and complaints as `*`
 * suppressions and hand every event to the host. `GET /unsubscribe?token=` shows a page that asks
 * and changes nothing, since mail scanners open every link; `POST` records the unsubscribe for the
 * token's list. The page's button and one-click mail apps both send it. With `undo=1` it takes that
 * back, and only that: a bounce, a complaint or an entry somebody else made stays. Cloudflare Email
 * Service has no webhook: its events come off a queue (`parseCloudflareEmailEvent`) and go
 * through the same `createProviderEventRecorder`.
 */
export function createPostmasterRouter<Env>(options: PostmasterRouterOptions<Env>): Router<Env> {
    const router = new Router<Env>();
    const doFetch = options.fetchImpl ?? fetch;
    const record = createProviderEventRecorder(options);

    if (options.resend) {
        router.post('/resend', async (c) => {
            const secret = options.resend!.webhookSecret(c.env);
            if (!secret) return errorResponse('Resend webhooks are not configured', 503, { code: 'NOT_CONFIGURED' });
            const body = await c.req.text();
            if (!(await verifyResendSignature(c.req, body, secret))) {
                return errorResponse('Invalid signature', 401, { code: 'UNAUTHORIZED' });
            }
            let payload: unknown;
            try {
                payload = JSON.parse(body);
            } catch {
                return errorResponse('Body is not JSON', 400, { code: 'VALIDATION_ERROR' });
            }
            const event = parseResendEvent(payload);
            if (!event) return errorResponse('Not a Resend event', 400, { code: 'VALIDATION_ERROR' });
            await record(c.env, event);
            return jsonResponse({ data: { received: event.raw, addresses: event.addresses.length } });
        });
    }

    if (options.ses) {
        const handleSes = async (c: { req: Request; env: Env; params: Record<string, string> }) => {
            const expected = options.ses!.pathSecret(c.env);
            if (!expected) {
                return errorResponse('SES webhooks are not configured', 503, { code: 'NOT_CONFIGURED' });
            }
            if (!timingSafeEqual(c.params.secret ?? '', expected)) {
                return errorResponse('Not found', 404, { code: 'NOT_FOUND' });
            }
            let payload: unknown;
            try {
                payload = await c.req.json();
            } catch {
                return errorResponse('Body is not JSON', 400, { code: 'VALIDATION_ERROR' });
            }
            if (options.ses!.verify && !(await options.ses!.verify(payload, c.req))) {
                return errorResponse('Invalid signature', 401, { code: 'UNAUTHORIZED' });
            }
            const parsed = parseSesNotification(payload);
            if (parsed.kind === 'subscribe') {
                if (!isSnsAddress(parsed.subscribeUrl)) {
                    return errorResponse('Not an SNS confirmation address', 400, { code: 'VALIDATION_ERROR' });
                }
                await doFetch(parsed.subscribeUrl, { redirect: 'manual' });
                return jsonResponse({ data: { subscribed: parsed.topicArn } });
            }
            if (parsed.kind === 'ignore') return jsonResponse({ data: { ignored: parsed.reason } });
            await record(c.env, parsed.event);
            return jsonResponse({ data: { received: parsed.event.raw, addresses: parsed.event.addresses.length } });
        };
        router.post('/ses', (c) => handleSes({ req: c.req, env: c.env, params: {} }));
        router.post('/ses/:secret', (c) => handleSes({ req: c.req, env: c.env, params: c.params }));
    }

    if (options.unsubscribe) {
        /** They left by a link, so a link may undo it. */
        const byLink = (entry: SuppressionEntry) => entry.reason === 'unsubscribe' && entry.source === 'link';
        const unsubscribe = async (c: { url: URL; env: Env }, action: 'look' | 'leave' | 'undo') => {
            const minter =
                typeof options.unsubscribe === 'function' ? options.unsubscribe(c.env) : options.unsubscribe!;
            if (!minter) return errorResponse('Unsubscribe links are not configured', 503, { code: 'NOT_CONFIGURED' });
            const claims = await minter.verify(c.url.searchParams.get('token'));
            if (!claims || claims.appId !== options.appId(c.env)) return unsubscribePage({ state: 'invalid' });
            const page = { address: claims.address, list: claims.list };
            if (action !== 'leave') {
                const held = await options.suppressions.check(claims.appId, [claims.address], claims.list);
                const left = held.find((entry) => entry.list === claims.list);
                if (action === 'look') {
                    return unsubscribePage(
                        left ? { state: 'done', ...page, undo: byLink(left) } : { state: 'ask', ...page },
                    );
                }
                if (held.some((entry) => !byLink(entry) || entry.list !== claims.list)) {
                    return unsubscribePage({ state: 'kept', ...page });
                }
                if (left && (await options.suppressions.unsuppress(claims.appId, claims.address, claims.list))) {
                    await options.onResubscribe?.(left, c.env);
                }
                return unsubscribePage({ state: 'back', ...page });
            }
            const entry = await options.suppressions.suppress(claims.appId, claims.address, 'unsubscribe', {
                list: claims.list,
                source: 'link',
            });
            await options.onUnsubscribe?.(entry, c.env);
            return unsubscribePage({ state: 'done', ...page, undo: byLink(entry) });
        };
        router.get('/unsubscribe', (c) => unsubscribe({ url: c.url, env: c.env }, 'look'));
        router.post('/unsubscribe', async (c) => {
            const undo = new URLSearchParams(await c.req.text()).get('undo') === '1';
            return unsubscribe({ url: c.url, env: c.env }, undo ? 'undo' : 'leave');
        });
    }

    return router;
}
