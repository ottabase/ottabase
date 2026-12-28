// ============================================================
// @ottabase/auth - When a person's earlier sign-ins stopped counting
// ============================================================
// A new password signs out every session, but that sign-out lives in KV, and another location can answer from an old
// copy for about a minute. Nothing lasting may be handed out on such a session: a passkey, an API key or a connected
// app would outlive it. So the app writes the moment to D1 as well, BEFORE it revokes anything, and what hands out
// lasting access compares the session with it, once before and once after its own write. A row written before the
// revocation is revoked by it; a row written later sees the mark.
// ============================================================

import { VerificationToken } from '@ottabase/ottaorm/models';
import { ensureOrmConnection } from './http';
import { readSessionIdentity } from './session-store';
import type { AuthEnv } from './types';

/** Longer than any session: browsers keep a cookie for 400 days at most. */
const KEEP_MS = 400 * 24 * 60 * 60 * 1000;

const identifierFor = (userId: string) => `access-ended:${userId}`;

/**
 * Everything this person signed in to before now may no longer hand out lasting access. Call it on a new password,
 * before `revokeAllUserSessions` and before revoking anything else.
 */
export async function markAccessEnded(userId: string, env: AuthEnv): Promise<void> {
    ensureOrmConnection(env);
    const identifier = identifierFor(userId);
    const at = Date.now();
    // A row of its own, never a replaced one: no reader finds the mark missing meanwhile
    await VerificationToken.create({ identifier, token: `${at}:${crypto.randomUUID()}`, expires: at + KEEP_MS });
    await VerificationToken.deleteExpiredFor(identifier);
}

/** Whether something created at `createdMs` is older than the person's last mark. Throws when D1 cannot say. */
export async function createdBeforeAccessEnd(userId: string, createdMs: number, env: AuthEnv): Promise<boolean> {
    ensureOrmConnection(env);
    const marks = (await VerificationToken.where({ identifier: identifierFor(userId) })) as VerificationToken[];
    return marks.some((mark) => !(createdMs >= Number.parseInt(String(mark.get('token')), 10)));
}

/**
 * Whether the request's session is older than the person's last new password, or there is none. For a route that hands
 * out something that outlives the session; ask before the write and again after it. Throws when D1 cannot say.
 */
export async function sessionPredatesAccessEnd(request: Request, env: AuthEnv): Promise<boolean> {
    const session = await readSessionIdentity(request, env);
    return !session || createdBeforeAccessEnd(session.userId, session.createdMs, env);
}
