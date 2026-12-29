// ============================================================
// @ottabase/auth - The marks that say when sign-ins stopped counting
// ============================================================
// Ending a session lives in KV, and another location can answer from an old copy for about a minute. The same moment
// is therefore written to D1 as well, which every location sees at once, and whatever changes something asks it.
//
// Three kinds of mark, all rows of `verification_tokens` under `access-ended:<userId>`:
//   - everything before a moment (a new password, "sign out everywhere"): identifier `access-ended:<userId>`,
//     token `<ms>:<uuid>`
//   - everything before a moment but one session ("sign out my other sessions"): the same identifier,
//     token `<ms>:<uuid>:keep:<jti>`
//   - one session (a sign-out): identifier `access-ended:<userId>:<jti>`, token `<ms>:<uuid>`
//
// Only the newest of the first two kinds counts, and it covers every mark from before it: whatever an older one
// ended was created before the newer one too, and the one session an older mark spared has to be newer than that
// mark to have set the new one. So a person has one such row, and one row for each session they ended since. Asking
// reads two rows at most, however often somebody signs out.
//
// This file reads no session: `session-store.ts` writes the marks, `access-ended.ts` asks them for a request.
// ============================================================

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { registerConnection } from '@ottabase/ottaorm';
import { VerificationToken } from '@ottabase/ottaorm/models';
import { redactErrorForLog } from '@ottabase/utils/http-errors';
import type { AuthEnv } from './types';

/** Longer than any session: browsers keep a cookie for 400 days at most. */
const KEEP_MS = 400 * 24 * 60 * 60 * 1000;

const everything = (userId: string) => `access-ended:${userId}`;
/** With the colon: `access-ended:u1` must not reach the rows of `u10`. */
const sessionsOf = (userId: string) => `${everything(userId)}:`;
const oneSession = (userId: string, jti: string) => `${sessionsOf(userId)}${jti}`;

function connect(env: AuthEnv): void {
    if (env.OBCF_D1) registerConnection('default', createD1Driver(env.OBCF_D1));
}

/** Tidying after a mark is stored. It never fails the mark: what it leaves behind is rows nobody is misled by. */
async function tidy(event: string, work: () => Promise<unknown>): Promise<void> {
    try {
        await work();
    } catch (error) {
        console.warn(JSON.stringify({ event, error: redactErrorForLog(error) }));
    }
}

/** A mark for everything, or for everything but one session: it takes the place of every mark the person had. */
async function writeForAll(userId: string, token: string, keepMs: number): Promise<void> {
    const identifier = everything(userId);
    // The new row first: no reader finds the person without a mark meanwhile
    await VerificationToken.create({ identifier, token, expires: Date.now() + keepMs });
    await tidy('auth_access_marks_replace_failed', () =>
        VerificationToken.deleteReplacedBy(identifier, token, sessionsOf(userId)),
    );
}

/**
 * Everything this person signed in to before now may no longer change anything. `revokeAllUserSessions` calls it. Call
 * it yourself, first, when you revoke more than sessions in one step (API keys, connected apps).
 */
export async function markAccessEnded(userId: string, env: AuthEnv): Promise<void> {
    connect(env);
    await writeForAll(userId, `${Date.now()}:${crypto.randomUUID()}`, KEEP_MS);
}

/** Every session of this person from before now is over, except `keepJti`. `keepMs`: how long a session may last. */
export async function markOtherSessionsEnded(
    userId: string,
    keepJti: string,
    env: AuthEnv,
    keepMs: number,
): Promise<void> {
    connect(env);
    await writeForAll(userId, `${Date.now()}:${crypto.randomUUID()}:keep:${keepJti}`, keepMs);
}

/** This one session is over. `keepMs`: how long a session may last. */
export async function markSessionEnded(userId: string, jti: string, env: AuthEnv, keepMs: number): Promise<void> {
    connect(env);
    await VerificationToken.create({
        identifier: oneSession(userId, jti),
        token: `${Date.now()}:${crypto.randomUUID()}`,
        expires: Date.now() + keepMs,
    });
    await tidy('auth_access_marks_sweep_failed', () => VerificationToken.deleteExpiredUnder(sessionsOf(userId)));
}

/**
 * Whether something created at `createdMs` is older than a mark of this person. With `jti` (a session) its own
 * sign-out counts too, and "every session but one" spares it when it is the one. Without it (a sign-in that is still
 * under way) every mark for the person counts: "sign out my other sessions" also ends a sign-in that had not finished
 * on another device. A mark that cannot be read as a moment counts as one that applies. Throws when D1 cannot say.
 */
export async function createdBeforeAccessEnd(
    userId: string,
    createdMs: number,
    env: AuthEnv,
    jti?: string,
): Promise<boolean> {
    connect(env);
    const own = jti ? oneSession(userId, jti) : null;
    const marks = (await VerificationToken.where({
        identifier: own ? { $in: [everything(userId), own] } : everything(userId),
    })) as VerificationToken[];
    return marks.some((mark) => {
        if (own && mark.get('identifier') === own) return true;
        const [at, , scope, kept] = String(mark.get('token')).split(':');
        if (scope === 'keep' && jti && jti === kept) return false;
        return !(createdMs >= Number.parseInt(at, 10));
    });
}
