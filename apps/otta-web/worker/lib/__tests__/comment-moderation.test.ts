import { Comment } from '@ottabase/comments';
import { configureComments } from '@ottabase/comments/moderation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commentModerator, DEFAULT_MODERATION_PER_MINUTE, spendModerationBudget } from '../comment-moderation';

vi.mock('../../../ottabase/config.loader', () => ({
    getOttabaseConfig: () => ({ appId: 'app-test' }),
}));

function kvStub(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
        data,
        get: vi.fn(async (key: string) => data.get(key) ?? null),
        put: vi.fn(async (key: string, value: string) => void data.set(key, value)),
    };
}

const comment = { body: 'buy my pills', targetType: 'post', targetId: 'p1', parentId: null, organizationId: null };
const answers = (spam: number, abuse = 0) => ({
    model: 'clef-2',
    answers: { spam: { type: 'noul', noul: spam }, abuse: { type: 'noul', noul: abuse } },
});

function envWith(extra: Record<string, unknown>) {
    const ai = { run: vi.fn(async () => answers(0.97)) };
    const kv = kvStub();
    const env = { OBCF_AI: ai, OBCF_KV: kv, COMMENTS_AI_MODERATION: 'true', ...extra } as unknown as CloudflareEnv;
    return { env, ai, kv };
}

describe('commentModerator', () => {
    it('is off unless switched on, and off without the AI or KV binding', () => {
        expect(commentModerator(envWith({ COMMENTS_AI_MODERATION: undefined }).env)).toBeNull();
        expect(commentModerator(envWith({ COMMENTS_AI_MODERATION: 'false' }).env)).toBeNull();
        expect(commentModerator(envWith({ OBCF_AI: undefined }).env)).toBeNull();
        // No KV means no budget, and a call nothing counts is unbounded spend.
        expect(commentModerator(envWith({ OBCF_KV: undefined }).env)).toBeNull();
        expect(commentModerator(envWith({}).env)).not.toBeNull();
    });

    it('holds a comment the model is confident about, asking Clef 2 with the text in state', async () => {
        const { env, ai, kv } = envWith({});
        expect(await commentModerator(env)!(comment)).toEqual({ hold: true, reason: 'spam' });

        const [model, body, options] = ai.run.mock.calls[0] as unknown as [string, Record<string, unknown>, unknown];
        expect(model).toBe('@cf/cloudflare/clef-2');
        expect(body.model).toBe('clef-2');
        expect(body.state).toEqual({ comment: 'buy my pills' });
        expect(Object.keys(body.questions as object)).toEqual(['spam', 'abuse']);
        expect(options).toEqual({}); // no gateway option
        expect(kv.put).toHaveBeenCalledTimes(1);
    });

    it('passes a comment the model is unsure about', async () => {
        const { env, ai } = envWith({});
        ai.run.mockResolvedValueOnce(answers(0.4, 0.3));
        expect(await commentModerator(env)!(comment)).toBeNull();
    });

    it('does not call the model once the minute is spent, and holds the comment for a person', async () => {
        const { env, ai } = envWith({ COMMENTS_AI_MODERATION_PER_MINUTE: '1' });
        ai.run.mockResolvedValueOnce(answers(0.1));
        const moderator = commentModerator(env)!;
        expect(await moderator(comment)).toBeNull();
        // One account cannot use up the budget and then post unchecked.
        expect(await moderator(comment)).toEqual({ hold: true, reason: 'budget' });
        expect(ai.run).toHaveBeenCalledTimes(1);
    });

    it('neither calls the model nor holds when KV fails: nothing can be counted', async () => {
        const { env, ai, kv } = envWith({});
        kv.get.mockRejectedValueOnce(new Error('kv down'));
        expect(await commentModerator(env)!(comment)).toBeNull();
        expect(ai.run).not.toHaveBeenCalled();
    });

    it('has no opinion when the model call fails', async () => {
        const { env, ai } = envWith({});
        ai.run.mockRejectedValueOnce(new Error('Workers AI is down'));
        expect(await commentModerator(env)!(comment)).toBeNull();
    });
});

describe('spendModerationBudget', () => {
    const now = () => 120_000; // minute 2

    it('counts each call in an app-scoped minute bucket', async () => {
        const kv = kvStub();
        expect(await spendModerationBudget(kv, 'app-a', 2, now)).toBe('ok');
        expect(await spendModerationBudget(kv, 'app-a', 2, now)).toBe('ok');
        expect(await spendModerationBudget(kv, 'app-a', 2, now)).toBe('spent');
        expect(kv.data.get('comments:moderation:app-a:2')).toBe('2');
        // Another app sharing the namespace has its own budget.
        expect(await spendModerationBudget(kv, 'app-b', 2, now)).toBe('ok');
    });

    it('is unavailable when the store fails, so nothing uncounted is spent', async () => {
        const broken = { get: async () => Promise.reject(new Error('kv down')), put: async () => undefined };
        expect(await spendModerationBudget(broken, 'app-a', DEFAULT_MODERATION_PER_MINUTE, now)).toBe('unavailable');
    });
});

describe('the moderator the worker registers reaches Comment.create', () => {
    afterEach(() => configureComments({}));

    // db-utils configures through the model-free subpath; the model reads the same module through
    // the package root. Two copies of it would make moderation silently do nothing.
    it("holds a member's comment as pending", async () => {
        vi.spyOn(console, 'info').mockImplementation(() => {});
        const baseCreate = vi
            .spyOn(Object.getPrototypeOf(Comment), 'create')
            .mockImplementation(async (row: unknown) => row as never);
        try {
            configureComments({ moderator: commentModerator(envWith({}).env) });
            const row = (await Comment.create({
                body: 'buy my pills',
                targetType: 'post',
                targetId: 'p1',
                userId: 'u1',
            })) as unknown as { status?: string };
            expect(row.status).toBe('pending');
        } finally {
            baseCreate.mockRestore();
        }
    });
});
