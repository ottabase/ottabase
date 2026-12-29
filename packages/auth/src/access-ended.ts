// ============================================================
// @ottabase/auth - When a person's earlier sign-ins stopped counting
// ============================================================
// Ending a session (a new password, a sign-out, "sign out my other sessions") lives in KV, and another location can
// answer from an old copy for about a minute. So the same moment is written to D1 as well (`access-marks.ts`), and:
//   - `getSession` asks it for every request that changes something, so such a session changes nothing;
//   - what hands out lasting access (a passkey, an API key, a connected app) asks it here, once before and once after
//     its own write. A row written before the mark is revoked by what follows the mark; a row written later sees it.
// ============================================================

import { createdBeforeAccessEnd } from './access-marks';
import { parseCookies } from './cookies';
import { readSessionIdentity, resolveSessionCookieName } from './session-store';
import type { AuthEnv } from './types';

export { createdBeforeAccessEnd, markAccessEnded } from './access-marks';

/** More than any JSON a route takes. A longer body (an upload) is not kept whole: see `requestBodyArrived`. */
const WHOLE_BODY_BYTES = 8 * 1024 * 1024;

/**
 * Wait until the body of a request that changes something has arrived, before anything looks at who sends it. The
 * session is judged when a handler asks for it, and a handler reads the body afterwards: a request held open at that
 * point would write whenever its sender lets the body go, also after the session was ended. Call it first thing for
 * every API request and hand on the request it gives back: `request = await requestBodyArrived(request, env)`. It
 * gives back the same request, body unread, when there is no session cookie or no body.
 *
 * A body past 8 MB (an upload) would be held in memory twice, so it is not waited for. It goes on as it comes, and
 * the session is asked about once more when its last byte is here: if it ended meanwhile, the body breaks off there
 * and the route's read of it fails.
 */
export async function requestBodyArrived(request: Request, env: AuthEnv): Promise<Request> {
    if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS' || !request.body) {
        return request;
    }
    if (!parseCookies(request.headers.get('Cookie'))[resolveSessionCookieName(env)]) return request;
    try {
        const reader = request.clone().body!.getReader();
        for (let seen = 0; seen <= WHOLE_BODY_BYTES; ) {
            const { done, value } = await reader.read();
            if (done) return request;
            seen += value.byteLength;
        }
        // Not awaited: a copy's cancel settles only when the other copy is done with too
        void reader.cancel().catch(() => undefined);
    } catch {
        return request; // A body that breaks off is for the route's own read to answer
    }
    const asked = new TransformStream<Uint8Array, Uint8Array>({
        async flush(controller) {
            const session = await readSessionIdentity(request, env);
            if (session && (await createdBeforeAccessEnd(session.userId, session.createdMs, env, session.jti))) {
                controller.error(new Error('The session ended while the request was being sent'));
            }
        },
    });
    return new Request(request, { body: request.body.pipeThrough(asked), duplex: 'half' } as RequestInit);
}

/**
 * Whether the request's session was ended (a new password since, its own sign-out, "sign out my other sessions" from
 * another one), or there is none. For a route that hands out something that outlives the session; ask before the
 * write and again after it. Throws when D1 cannot say.
 */
export async function sessionPredatesAccessEnd(request: Request, env: AuthEnv): Promise<boolean> {
    const session = await readSessionIdentity(request, env);
    return !session || createdBeforeAccessEnd(session.userId, session.createdMs, env, session.jti);
}
