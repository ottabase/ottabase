// ============================================================
// Comment moderation by a decision model (Cloudflare Workers AI, Clef 2)
// ============================================================
// OFF unless COMMENTS_AI_MODERATION is "true". When on, a signed-in member's comment is shown
// to the model before it is stored, and one the model is confident is spam or abuse starts
// `pending` in Admin > Content > Comments instead of going live. Guest comments are not sent:
// they already wait for a person.
//
// It only ever makes a comment wait. Anything that goes wrong (no OBCF_AI or OBCF_KV binding,
// KV failing, a model error, a slow answer) leaves the comment as it would have been with
// this off.
//
// The call is billed to this app's Cloudflare account, and any signed-in member can trigger
// it, so it runs inside a budget: COMMENTS_AI_MODERATION_PER_MINUTE calls a minute for the
// whole app (default 30). The budget needs KV; without KV the model is not called at all,
// because a call nothing counts is unbounded spend. Once a minute's budget is spent, members'
// comments WAIT for a person until the next minute: signed-in commenters have no other rate
// limit, so letting them through unchecked would let one account use up the budget and then
// post freely.
//
// To ask more (a spoiler question, a house rule), pass `questions` and `context` below; see
// packages/comments/README.md, "Moderation before a comment is stored".
// ============================================================

import { createAiClient } from '@ottabase/cf/ai';
import { createDecisionModerator, type CommentDecide, type CommentModerator } from '@ottabase/comments/moderation';
import { getOttabaseConfig } from '../../ottabase/config.loader';

/** Calls a minute across the app when COMMENTS_AI_MODERATION_PER_MINUTE is unset or invalid. */
export const DEFAULT_MODERATION_PER_MINUTE = 30;
const WINDOW_SECONDS = 60;

/** The KV surface the budget needs. Matches `KVNamespace`, and keeps this testable. */
export interface ModerationBudgetStore {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

/**
 * `ok` when this minute still has room, having counted the call; `spent` when it has none;
 * `unavailable` when the store fails (nothing can be counted, so nothing may be spent).
 * Approximate under concurrency (read, then write), like the app's other KV windows.
 */
export type ModerationBudget = 'ok' | 'spent' | 'unavailable';

export async function spendModerationBudget(
    store: ModerationBudgetStore,
    appId: string,
    perMinute: number,
    now: () => number = Date.now,
): Promise<ModerationBudget> {
    const key = `comments:moderation:${appId}:${Math.floor(now() / 1000 / WINDOW_SECONDS)}`;
    try {
        const used = Number((await store.get(key)) ?? '0');
        const count = Number.isFinite(used) && used > 0 ? used : 0;
        if (count >= perMinute) return 'spent';
        await store.put(key, String(count + 1), { expirationTtl: WINDOW_SECONDS * 2 });
        return 'ok';
    } catch {
        return 'unavailable';
    }
}

interface ModerationEnv {
    COMMENTS_AI_MODERATION?: string;
    COMMENTS_AI_MODERATION_PER_MINUTE?: string;
}

/**
 * The moderator for this request's bindings, or null when moderation is off or cannot run.
 * Cheap to build: called on every request by `ensureDbConnection`.
 */
export function commentModerator(env: CloudflareEnv): CommentModerator | null {
    const vars = env as unknown as ModerationEnv;
    if (vars.COMMENTS_AI_MODERATION?.trim().toLowerCase() !== 'true') return null;
    const ai = (env as unknown as { OBCF_AI?: CloudflareEnv['OBCF_AI'] }).OBCF_AI;
    const kv = (env as unknown as { OBCF_KV?: ModerationBudgetStore }).OBCF_KV;
    if (!ai || !kv) return null;

    const asked = Number.parseInt(vars.COMMENTS_AI_MODERATION_PER_MINUTE ?? '', 10);
    const perMinute = Number.isFinite(asked) && asked > 0 ? asked : DEFAULT_MODERATION_PER_MINUTE;
    // No gateway option: Workers AI is asked directly.
    // The generated env types `Ai` globally; the client takes the same binding typed by @cloudflare/workers-types.
    const client = createAiClient({ ai: ai as never });

    const decide: CommentDecide = async (state, questions) => {
        const decided = await client.decide(state, questions);
        if (!decided.success) return null;
        // Only yes/no questions are asked, so only their probabilities are read.
        return Object.fromEntries(
            Object.entries(decided.data.answers).flatMap(([id, answer]) =>
                answer.type === 'noul' && typeof answer.noul === 'number' ? [[id, answer.noul]] : [],
            ),
        );
    };
    const ask = createDecisionModerator({ decide });
    return async (comment) => {
        const { appId } = getOttabaseConfig(env as unknown as Record<string, unknown>);
        const budget = await spendModerationBudget(kv, appId, perMinute);
        // Over budget is not a failure: hold, so a burst cannot buy unchecked comments.
        if (budget === 'spent') return { hold: true, reason: 'budget' };
        return budget === 'ok' ? ask(comment) : null;
    };
}
