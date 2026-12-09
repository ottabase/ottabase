// ============================================================
// @ottabase/ottaai: Tool loop
// ============================================================
// Headless and transport-free: it only needs a `complete` function, so it runs the
// same over the instrumented client, the mock transport or anything else that
// answers `AiCallOptions` with the client's result shape.
// ============================================================

import type { AiMessage, AiToolCall, AiToolChoice, AiToolDefinition } from './content';
import { AI_ERROR_CODES, type AiErrorCode } from './errors';
import type { AiCallOptions, AiCallResult } from './resolver/transport';

/** What `client.complete()` returns. */
export type AiCompleteResult =
    | { ok: true; result: AiCallResult }
    | { ok: false; code: AiErrorCode; message: string; status?: number };

/** One tool's outcome. `content` goes back to the model as the tool result. */
export interface AiToolOutcome {
    content: string;
    isError?: boolean;
}

/**
 * Bounds of one `runWithTools`: model calls (default and hard ceiling), tool calls run from one
 * reply, and the characters of tool output sent back (one result, and the whole run). The model
 * decides how many tools to call and what they return is re-sent on every later step, so without
 * the last three a single question has no ceiling on queries or on input tokens.
 */
export const AI_TOOL_LOOP_LIMITS = Object.freeze({
    defaultSteps: 6,
    maxSteps: 20,
    callsPerStep: 8,
    resultCharacters: 24_000,
    runCharacters: 96_000,
});

export interface RunWithToolsOptions {
    /** Usually `(options) => client.complete({ ...options, maxTokens: 1024 })`. */
    complete: (options: AiCallOptions) => Promise<AiCompleteResult>;
    messages: AiMessage[];
    tools: AiToolDefinition[];
    /** Runs one tool. A throw becomes an error result sent to the model, never a crash. */
    execute: (call: AiToolCall, context: { signal?: AbortSignal }) => Promise<AiToolOutcome>;
    /** Model calls, default 6, capped at 20. */
    maxSteps?: number;
    /**
     * Sent with the first model call only: a forced choice (`required`, `{ name }`) on every
     * step would never end. The loop itself sends `none` with the last allowed call (and once
     * the output budget is spent), so the final paid call produces an answer, not tool calls
     * that would never run.
     */
    toolChoice?: AiToolChoice;
    /** Tool calls run from one reply, default 8. The rest are answered with an error the model can act on. */
    maxCallsPerStep?: number;
    /** Characters of one tool result sent back, default 24,000. A longer one is cut, with a note. */
    maxResultCharacters?: number;
    /** Characters of tool output sent back over the whole run, default 96,000. */
    maxRunCharacters?: number;
    signal?: AbortSignal;
}

export type RunWithToolsResult = (
    | { ok: true; result: AiCallResult }
    | { ok: false; code: AiErrorCode; message: string; status?: number }
) & {
    /** Every step's tool calls, in order. */
    steps: AiToolCall[][];
    /** Tokens of every model call added up (`result.tokens` is the last call alone). Null when no call reported any. */
    usage: { input: number; output: number; cached?: number } | null;
    /** The input messages plus every assistant turn and tool result, ending with the final answer when ok. */
    messages: AiMessage[];
};

/**
 * The assistant turn to append after a result: its text, its tool calls, and the provider's
 * replay copy (signed thinking / thought signatures a tool loop must send back).
 */
export function assistantTurn(result: AiCallResult): AiMessage {
    return {
        role: 'assistant',
        content: result.text,
        ...(result.toolCalls?.length ? { toolCalls: result.toolCalls } : {}),
        ...(result.replay ? { replay: result.replay } : {}),
    };
}

/**
 * Call the model, run the tools it asks for, feed the results back, repeat.
 *
 * Stops when a reply carries no tool calls, or after `maxSteps` model calls. The last allowed
 * call goes out with `toolChoice: 'none'`, so a conforming model answers in text; should it
 * call tools anyway, `result.finishReason` is `tool_calls` and those calls were NOT executed.
 */
export async function runWithTools(options: RunWithToolsOptions): Promise<RunWithToolsResult> {
    // A non-finite value (NaN, Infinity) falls back to the default: NaN compares false to
    // everything, so letting it through would remove the hard cap.
    const requested = Number.isFinite(options.maxSteps) ? options.maxSteps! : AI_TOOL_LOOP_LIMITS.defaultSteps;
    const maxSteps = Math.max(1, Math.min(Math.floor(requested), AI_TOOL_LOOP_LIMITS.maxSteps));
    const maxCalls = bound(options.maxCallsPerStep, AI_TOOL_LOOP_LIMITS.callsPerStep);
    const maxResult = bound(options.maxResultCharacters, AI_TOOL_LOOP_LIMITS.resultCharacters);
    let budget = bound(options.maxRunCharacters, AI_TOOL_LOOP_LIMITS.runCharacters);
    const known = new Set(options.tools.map((tool) => tool.name));
    const messages = [...options.messages];
    const steps: AiToolCall[][] = [];
    let usage: RunWithToolsResult['usage'] = null;

    for (let step = 0; ; step += 1) {
        if (options.signal?.aborted) {
            return {
                ok: false,
                code: AI_ERROR_CODES.TIMEOUT,
                message: 'The tool loop was aborted.',
                steps,
                usage,
                messages,
            };
        }
        // A forced choice applies to the first call only: after the tool ran, forcing again
        // would make the model call a tool on every step until maxSteps. The LAST call, and any
        // call once the run's output budget is spent, forbids tools instead: calls it made there
        // would never run (the loop ends, or every result would be "Not run"), so the model must
        // spend that call answering. The caller's own first-step choice wins over 'none' so a
        // one-step run that exists to force one tool call still can.
        const last = step + 1 >= maxSteps || budget <= 0;
        const toolChoice: AiToolChoice | undefined =
            step === 0 && options.toolChoice ? options.toolChoice : last ? 'none' : undefined;
        const response = await options.complete({
            messages: [...messages],
            tools: options.tools,
            ...(toolChoice ? { toolChoice } : {}),
            ...(options.signal ? { signal: options.signal } : {}),
        });
        if (!response.ok) return { ...response, steps, usage, messages };

        usage = addTokens(usage, response.result.tokens);
        const calls = response.result.toolCalls ?? [];
        messages.push(assistantTurn(response.result));
        if (calls.length === 0 || step + 1 >= maxSteps) return { ...response, steps, usage, messages };

        steps.push(calls);
        // ponytail: sequential tool execution; run calls of one turn with Promise.all when tools are slow and independent.
        for (const [index, call] of calls.entries()) {
            // Every call gets an answer (a provider refuses a turn with an unanswered one), but
            // only the first `maxCalls` run, and none once the run's output budget is spent.
            const notRun = !known.has(call.name)
                ? `Unknown tool "${call.name}".`
                : index >= maxCalls
                  ? `Not run: at most ${maxCalls} tool calls per turn. Call it again in the next turn if it is still needed.`
                  : budget <= 0
                    ? 'Not run: this question has used up its tool output. Answer with what you already have.'
                    : options.signal?.aborted
                      ? 'Not run: the request was cancelled.'
                      : null;
            let outcome: AiToolOutcome;
            if (notRun !== null) outcome = { content: notRun, isError: true };
            else {
                // Only what a tool returned is cut and counted; the loop's own notes above are short.
                outcome = await runOne(options, call);
                const allowed = Math.min(maxResult, budget);
                const length = outcome.content.length;
                budget -= Math.min(length, allowed);
                if (length > allowed) {
                    outcome = {
                        ...outcome,
                        content: `${outcome.content.slice(0, allowed)}\n[cut: ${length - allowed} more characters. Ask for less: fewer records, or one record at a time.]`,
                    };
                }
            }
            messages.push({
                role: 'tool',
                toolCallId: call.id,
                name: call.name,
                content: outcome.content,
                ...(outcome.isError ? { isError: true } : {}),
            });
        }
    }
}

type Tokens = NonNullable<RunWithToolsResult['usage']>;

function addTokens(total: Tokens | null, step: Tokens | null): Tokens | null {
    if (!step) return total;
    const cached = (total?.cached ?? 0) + (step.cached ?? 0);
    return {
        input: (total?.input ?? 0) + step.input,
        output: (total?.output ?? 0) + step.output,
        ...(cached ? { cached } : {}),
    };
}

/** A positive whole number, or the default: NaN and Infinity must never lift a bound. */
function bound(value: number | undefined, fallback: number): number {
    return Number.isFinite(value) && value! >= 1 ? Math.floor(value!) : fallback;
}

async function runOne(options: RunWithToolsOptions, call: AiToolCall): Promise<AiToolOutcome> {
    try {
        return await options.execute(call, { signal: options.signal });
    } catch (thrown) {
        // The message reaches the MODEL (and so, possibly, the user): tools should throw
        // messages written for that audience.
        return {
            content: `Tool "${call.name}" failed: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
            isError: true,
        };
    }
}
