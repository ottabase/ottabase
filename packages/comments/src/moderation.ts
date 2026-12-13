// Moderation before a comment is stored. The package never calls a model or reads a binding:
// the host registers a moderator with configureComments(), and Comment.create() asks it about
// every comment that would otherwise go live. A moderator can only make a comment wait
// ('pending'); it can never publish one, and a moderator that fails, times out or has no
// opinion leaves the comment exactly as it would have been without it.

/** What a moderator is told about a comment. Never the author's id or email. */
export interface CommentModerationInput {
    body: string;
    targetType: string;
    targetId: string;
    parentId: string | null;
    organizationId: string | null;
}

/** Hold the comment for a person, with a short machine reason ("spam"), or null for no opinion. */
export type CommentModerationVerdict = { hold: true; reason: string } | null;

export type CommentModerator = (
    input: CommentModerationInput,
) => Promise<CommentModerationVerdict | undefined> | CommentModerationVerdict | undefined;

export interface CommentsConfig {
    /** Asked before a comment that would be `active` is stored. Null turns moderation off. */
    moderator?: CommentModerator | null;
    /** The longest a moderator may take before the comment goes ahead without it. Default 4000. */
    moderationTimeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 4000;
let moderator: CommentModerator | null = null;
let timeoutMs = DEFAULT_TIMEOUT_MS;

/**
 * Set by the host, per request or once (like `registerConnection`). Each call replaces the
 * whole config, so `configureComments({})` turns moderation off.
 */
export function configureComments(config: CommentsConfig): void {
    moderator = config.moderator ?? null;
    timeoutMs =
        config.moderationTimeoutMs && config.moderationTimeoutMs > 0 ? config.moderationTimeoutMs : DEFAULT_TIMEOUT_MS;
}

/**
 * The registered moderator's verdict, or null when there is none, it has no opinion, it throws
 * or it runs out of time. Never throws: a broken moderator must not stop people commenting.
 */
export async function moderateComment(input: CommentModerationInput): Promise<CommentModerationVerdict> {
    const ask = moderator;
    if (!ask || !input.body.trim()) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const verdict = await Promise.race([
            Promise.resolve(ask(input)),
            new Promise<null>((resolve) => {
                timer = setTimeout(() => resolve(null), timeoutMs);
            }),
        ]);
        return verdict?.hold ? { hold: true, reason: String(verdict.reason || 'held').slice(0, 80) } : null;
    } catch (error) {
        // The name only: a thrown value can carry the comment or a token into the log.
        console.warn(
            JSON.stringify({
                event: 'comments.moderator_failed',
                error: error instanceof Error ? error.name : 'unknown',
            }),
        );
        return null;
    } finally {
        if (timer) clearTimeout(timer);
    }
}

// ── A moderator over a decision model ────────────────────────────────────────

/** A yes/no question about the comment. Yes means "hold it". */
export interface CommentModerationQuestion {
    instructions: string;
    criteria?: { true?: string; false?: string };
    /** Hold at this probability of yes or above. Defaults to the moderator's `holdAt`. */
    holdAt?: number;
}

/**
 * The model call, supplied by the host (otta-web adapts `AiClient.decide` from
 * `@ottabase/cf/ai`). Returns the probability of yes per question id, or null when the model
 * could not be asked or failed.
 */
export type CommentDecide = (
    state: unknown,
    questions: Record<string, { type: 'noul'; instructions: string; criteria?: { true?: string; false?: string } }>,
) => Promise<Record<string, number> | null>;

export const DEFAULT_COMMENT_MODERATION_QUESTIONS = {
    spam: {
        instructions: 'Is this comment spam, an advertisement, or posted mainly to promote a link, product or service?',
        criteria: {
            true: 'Promotion or link-dropping unrelated to the discussion, gibberish, or mass-posted filler.',
            false: 'A real remark, question or reply, even a short, blunt or critical one.',
        },
    },
    abuse: {
        instructions: 'Is this comment abusive: harassment, hate, a threat, or sexual content aimed at someone?',
        criteria: {
            true: 'Attacks or demeans a person or a group, threatens, or is sexually explicit.',
            false: 'Disagreement, criticism, strong language about ideas, or a joke that attacks no one.',
        },
    },
} satisfies Record<string, CommentModerationQuestion>;

export interface DecisionModeratorOptions {
    decide: CommentDecide;
    /** Replaces the defaults. Spread `DEFAULT_COMMENT_MODERATION_QUESTIONS` to add to them. */
    questions?: Record<string, CommentModerationQuestion>;
    /** Probability of yes that holds a comment. Default 0.8: only confident answers hold. */
    holdAt?: number;
    /**
     * More for the model to judge against, from the host: what the comment is on (a film's title
     * and synopsis for a "does this give away the ending?" question). Null adds nothing. A throw
     * here is a moderator failure: the comment goes ahead.
     */
    context?: (
        input: CommentModerationInput,
    ) => Promise<Record<string, unknown> | null> | Record<string, unknown> | null;
}

/**
 * A moderator that holds a comment when the model is confident any question is a yes. The
 * comment travels in `state` only, so nothing a commenter writes can become an instruction.
 */
export function createDecisionModerator(options: DecisionModeratorOptions): CommentModerator {
    const questions = options.questions ?? DEFAULT_COMMENT_MODERATION_QUESTIONS;
    const holdAt = options.holdAt ?? 0.8;
    const asked = Object.fromEntries(
        Object.entries(questions).map(([id, q]) => [
            id,
            { type: 'noul' as const, instructions: q.instructions, ...(q.criteria ? { criteria: q.criteria } : {}) },
        ]),
    );
    return async (input) => {
        const context = (await options.context?.(input)) ?? {};
        const yes = await options.decide({ ...context, comment: input.body }, asked);
        if (!yes) return null;
        const crossed = Object.entries(questions)
            .filter(([id, q]) => typeof yes[id] === 'number' && yes[id] >= (q.holdAt ?? holdAt))
            .map(([id]) => id);
        return crossed.length ? { hold: true, reason: crossed.join(',') } : null;
    };
}
