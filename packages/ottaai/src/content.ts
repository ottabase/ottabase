// ============================================================
// @ottabase/ottaai — Call content: images + JSON output
// ============================================================
// The provider-NEUTRAL half of multimodal input and structured output. Lives in
// the dependency-free root so a browser upload form, a worker route and every
// transport read the SAME mime list, the SAME size limits and the SAME parser.
//
// The provider-SPECIFIC half — how an image part or a JSON request is spelled
// on each wire — lives in `transports/wire.ts`, next to the dialect it belongs to.
// ============================================================

import type { AiCapability } from './registry';

/**
 * Image types every wire with verified image support accepts.
 *
 * The INTERSECTION, not the union: Anthropic accepts exactly these four, and a type one
 * provider takes and another rejects turns a provider switch into a 400 that reads as a
 * bug in the image rather than in the selection.
 */
export const AI_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;

export type AiImageMimeType = (typeof AI_IMAGE_MIME_TYPES)[number];

/**
 * One part of a multi-part message.
 *
 * IMAGES ARE INLINE BASE64 ONLY — no URLs. A URL makes the PROVIDER fetch from wherever the
 * caller pointed it (Gemini cannot fetch arbitrary URLs at all), and the bytes the model saw
 * are then no longer the bytes the app validated and sized.
 */
export type AiContentPart =
    | { type: 'text'; text: string }
    | {
          type: 'image';
          mimeType: AiImageMimeType;
          /** Standard base64 of the image bytes. NO `data:` prefix. */
          data: string;
      };

/**
 * A chat message. Images are accepted in `user` messages only.
 *
 * TOOL TURNS: an `assistant` message carries the turn's `toolCalls` (its `content` is whatever
 * text came with them, often `''`), and each result is a `tool` message with the `toolCallId`
 * it answers and a STRING `content`. Replay the assistant turn exactly as the result returned
 * it; `runWithTools` does that for you.
 */
export interface AiMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string | AiContentPart[];
    name?: string;
    /** `assistant` only: the tool calls this turn made. */
    toolCalls?: AiToolCall[];
    /** `tool` only: the id of the call this result answers. Must match an earlier assistant tool call. */
    toolCallId?: string;
    /** `tool` only: the result reports a failure. Anthropic carries it as `is_error`; elsewhere it shapes the payload. */
    isError?: boolean;
    /**
     * `assistant` only: the provider's own copy of this turn, from `AiCallResult.replay`. Pass it
     * back UNTOUCHED. See `AiProviderReplay`.
     */
    replay?: AiProviderReplay;
}

/**
 * The provider's own copy of an assistant turn, to be sent back verbatim on the next call.
 *
 * OPAQUE, AND REQUIRED FOR A TOOL LOOP ON SOME MODELS. Claude 5.x thinks by default and
 * Gemini 2.5/3 sign their reasoning: both require the signed thinking blocks / thought
 * signatures of a tool-use turn to come back unmodified, or the next call is a 400. Rebuilding
 * the turn from `toolCalls` alone drops them. The wire builder uses `content` when `wire` is
 * its own dialect and rebuilds from `toolCalls` otherwise.
 *
 * Server-side data: it is sent to the provider as-is, so never accept it from a browser.
 */
export interface AiProviderReplay {
    /** The dialect that produced it (`anthropic`, `google`). */
    wire: string;
    content: unknown;
}

/**
 * A tool the model may call.
 *
 * THE SAME STRUCTURE `@ottabase/mcp` PRODUCES, so an app hands an MCP tool list straight to a
 * call without mapping. Extra keys an MCP descriptor carries (`title`, `annotations`, ...) are
 * tolerated and never sent: each wire builder picks these three fields by name.
 */
export interface AiToolDefinition {
    /** ^[a-zA-Z0-9_-]{1,64}$ */
    name: string;
    description: string;
    /** JSON Schema with `type: 'object'` at the root. */
    inputSchema: Record<string, unknown>;
}

/**
 * Which tools the model may (or must) call.
 *
 * `required` means "call at least one tool"; `{ name }` forces that one tool. Both are FORCED
 * tool use, which some reasoning/thinking configurations refuse: keep `auto` unless the task
 * genuinely cannot proceed without a call.
 */
export type AiToolChoice = 'auto' | 'none' | 'required' | { name: string };

/** One tool call the model made. `arguments` is always a parsed object, never a JSON string. */
export interface AiToolCall {
    id: string;
    name: string;
    arguments: Record<string, unknown>;
}

/** Ceilings enforced before a tool request is built. 128 is Groq's documented maximum, the lowest stated cap of the wires. */
export const AI_TOOL_LIMITS = Object.freeze({
    tools: 128,
});

/**
 * Ask for a JSON object instead of prose.
 *
 * THE ROOT IS ALWAYS AN OBJECT. OpenAI's `json_object` and every provider's strict structured
 * output require one, so an array-rooted contract would work on some providers and fail on
 * the rest. Wrap a list in a property (`{ "items": [...] }`).
 *
 * TWO TIERS, because "JSON" means different things on different wires:
 *
 *  • default — the provider's JSON MODE where it has one (valid JSON, no schema enforcement),
 *    with `schema` written into the system instruction. Accepts ANY JSON Schema on EVERY
 *    provider, so a schema that works with one tenant's key works with all of them.
 *  • `strict: true` — the provider ENFORCES `schema` where its wire supports that (OpenAI,
 *    Mistral, Perplexity, Anthropic, Gemini), and falls back to the default tier where it
 *    does not (DeepSeek, Groq, Azure, dynamic routes, Unified Billing). The schema must then
 *    fit the strict subset those providers share: every property listed in `required`,
 *    `additionalProperties: false` on every object. A schema outside it is a provider 400.
 *
 * Either way the package checks only that the reply parses to an object: validate the shape
 * yourself (zod, valibot, …) before trusting it.
 */
export interface AiResponseFormat {
    type: 'json';
    schema?: Record<string, unknown>;
    /** Ask the provider to ENFORCE `schema` where it can. Requires `schema`. Default false. */
    strict?: boolean;
    /** Schema name, where a provider wants one. `^[a-zA-Z0-9_-]{1,64}$`. Default `response`. */
    name?: string;
}

/**
 * Hard ceilings the package enforces before a request is built.
 *
 * Byte limits are the STRICTEST verified limit across the wires that accept images, so a
 * request that passes here is not rejected for size by whichever provider the resolver
 * happens to select. Image COUNT is narrower on some providers (Groq 3, Mistral 8, Azure 10);
 * the gateway transport enforces those per provider and refuses before sending.
 *
 * A provider-compatibility floor, not a product budget: an app route should set its own,
 * tighter limits (otta-web's `/api/ai/complete` does).
 */
export const AI_CONTENT_LIMITS = Object.freeze({
    /** Decoded bytes per image. Anthropic allows 10 MB of BASE64 per image (≈7.5 MB decoded). */
    imageBytes: 5 * 1024 * 1024,
    /**
     * Decoded bytes across all images in one request. Gemini caps the WHOLE inline request at
     * 20 MB; 14 MB decoded is ≈18.7 MB as base64, leaving room for the text.
     */
    totalImageBytes: 14 * 1024 * 1024,
    /** Images per request, before any provider-specific cap. */
    images: 20,
});

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const SCHEMA_NAME = /^[a-zA-Z0-9_-]{1,64}$/;

/** Decoded byte length of a base64 string, without decoding it. */
export function base64DecodedBytes(data: string): number {
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
    return Math.floor((data.length * 3) / 4) - padding;
}

/** The text of a message, with image parts dropped. */
export function messageText(content: AiMessage['content']): string {
    if (typeof content === 'string') return content;
    return content
        .filter((part): part is Extract<AiContentPart, { type: 'text' }> => part.type === 'text')
        .map((part) => part.text)
        .join('\n');
}

/** Whether any message carries an image part. */
export function hasImages(messages: readonly AiMessage[]): boolean {
    return messages.some((m) => typeof m.content !== 'string' && m.content.some((part) => part.type === 'image'));
}

/**
 * The capabilities a call NEEDS from the model that serves it.
 *
 * The instrumented client checks these against the TASK's `requiredCapabilities`, because the
 * task declaration is what filtered the credential and the platform model in the first place.
 * A call that needs `vision` on a task that never asked for it was resolved without that
 * filter, and could be sent to a text-only model.
 */
export function capabilitiesForCall(input: {
    messages: readonly AiMessage[];
    responseFormat?: AiResponseFormat;
    tools?: readonly AiToolDefinition[];
}): AiCapability[] {
    const needed: AiCapability[] = [];
    if (hasImages(input.messages)) needed.push('vision');
    if (input.responseFormat) needed.push('json');
    // Tool-shaped HISTORY needs a tool-speaking route too, not just a `tools` list: a route that
    // cannot carry tools cannot carry a replayed tool call or its result either.
    if (input.tools !== undefined || hasToolTurns(input.messages)) needed.push('tools');
    return needed;
}

/** Whether any message is a tool call or a tool result. */
export function hasToolTurns(messages: readonly AiMessage[]): boolean {
    return messages.some((m) => m.role === 'tool' || (m.toolCalls?.length ?? 0) > 0);
}

/**
 * Tool-call arguments as an object, or `undefined` when they are not one.
 *
 * Accepts an object (Anthropic `input`, Gemini `args`) or a JSON string (OpenAI-shaped
 * `arguments`). An EMPTY string is `{}`: it is how a call to a tool without parameters arrives
 * on some OpenAI-compatible providers. Nothing else is repaired.
 */
export function parseToolArguments(value: unknown): Record<string, unknown> | undefined {
    if (isPlainObject(value)) return value;
    if (typeof value !== 'string') return undefined;
    if (value.trim() === '') return {};
    try {
        const parsed: unknown = JSON.parse(value);
        return isPlainObject(parsed) ? parsed : undefined;
    } catch {
        return undefined;
    }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Validate a tool list and choice from an untrusted shape. Extra keys on a descriptor are tolerated. */
function validateTools(tools: unknown, toolChoice: unknown): string | null {
    if (tools === undefined) {
        return toolChoice === undefined ? null : 'toolChoice requires tools.';
    }
    if (!Array.isArray(tools) || tools.length === 0) return 'tools must be a non-empty array.';
    if (tools.length > AI_TOOL_LIMITS.tools) return `${tools.length} tools; the limit is ${AI_TOOL_LIMITS.tools}.`;
    const names = new Set<string>();
    for (const [index, raw] of tools.entries()) {
        const tool = raw as { name?: unknown; description?: unknown; inputSchema?: unknown } | null;
        const where = `tools[${index}]`;
        if (!isPlainObject(tool)) return `${where} must be an object.`;
        if (typeof tool.name !== 'string' || !SCHEMA_NAME.test(tool.name)) {
            return `${where}.name must match ^[a-zA-Z0-9_-]{1,64}$.`;
        }
        if (names.has(tool.name)) return `${where}.name "${tool.name}" is not unique.`;
        names.add(tool.name);
        if (typeof tool.description !== 'string') return `${where}.description must be a string.`;
        if (!isPlainObject(tool.inputSchema) || tool.inputSchema.type !== 'object') {
            return `${where}.inputSchema must be a JSON Schema with type "object".`;
        }
    }
    if (toolChoice === undefined || toolChoice === 'auto' || toolChoice === 'none' || toolChoice === 'required') {
        return null;
    }
    const forced = toolChoice as { name?: unknown } | null;
    if (!isPlainObject(forced) || typeof forced.name !== 'string' || !names.has(forced.name)) {
        return 'toolChoice must be "auto", "none", "required" or { name } of a listed tool.';
    }
    return null;
}

/** Validate the tool fields of one message. `callIds` collects the assistant call ids seen so far. */
function validateToolTurn(
    m: {
        role?: unknown;
        content?: unknown;
        toolCalls?: unknown;
        toolCallId?: unknown;
        isError?: unknown;
        replay?: unknown;
    },
    where: string,
    callIds: Set<string>,
): string | null {
    if (m.toolCalls !== undefined) {
        if (m.role !== 'assistant') return `${where}.toolCalls is only accepted on assistant messages.`;
        if (!Array.isArray(m.toolCalls)) return `${where}.toolCalls must be an array.`;
        for (const [i, raw] of m.toolCalls.entries()) {
            const call = raw as { id?: unknown; name?: unknown; arguments?: unknown } | null;
            if (
                !isPlainObject(call) ||
                typeof call.id !== 'string' ||
                call.id === '' ||
                typeof call.name !== 'string'
            ) {
                return `${where}.toolCalls[${i}] needs a string id and name.`;
            }
            if (!isPlainObject(call.arguments)) return `${where}.toolCalls[${i}].arguments must be an object.`;
            callIds.add(call.id);
        }
    }
    if (m.replay !== undefined) {
        const replay = m.replay as { wire?: unknown } | null;
        if (m.role !== 'assistant' || !isPlainObject(replay) || typeof replay.wire !== 'string') {
            return `${where}.replay is only accepted on assistant messages, as { wire, content }.`;
        }
    }
    if (m.role === 'tool') {
        if (typeof m.toolCallId !== 'string' || !callIds.has(m.toolCallId)) {
            return `${where}.toolCallId must answer a tool call from an earlier assistant message.`;
        }
        if (typeof m.content !== 'string') return `${where}.content must be a string for a tool result.`;
        if (m.isError !== undefined && typeof m.isError !== 'boolean') return `${where}.isError must be a boolean.`;
    } else if (m.toolCallId !== undefined || m.isError !== undefined) {
        return `${where}: toolCallId and isError are only accepted on tool messages.`;
    }
    return null;
}

/**
 * Validate call content before any request is built.
 *
 * Runs on UNTRUSTED shapes on purpose (`unknown` reads, `typeof` checks): call options are
 * often assembled from a request body, and a provider answering a malformed part with its
 * own schema error debugs as a transport bug.
 */
export function validateCallContent(input: {
    messages: unknown;
    responseFormat?: unknown;
    tools?: unknown;
    toolChoice?: unknown;
}): { ok: true } | { ok: false; message: string } {
    if (!Array.isArray(input.messages) || input.messages.length === 0) {
        return { ok: false, message: 'messages must be a non-empty array.' };
    }

    const toolProblem = validateTools(input.tools, input.toolChoice);
    if (toolProblem) return { ok: false, message: toolProblem };
    // Not combined in v1: a turn that calls tools has no reply to hold to the JSON guarantee,
    // and some providers (Gemini before 3) answer the combination with a 400. Run the tool
    // loop, then ask for JSON on a fresh call carrying the loop's final text.
    if (input.tools !== undefined && input.responseFormat !== undefined) {
        return { ok: false, message: 'responseFormat and tools cannot be combined in one call.' };
    }

    let images = 0;
    let imageBytes = 0;
    const callIds = new Set<string>();
    for (const [index, message] of input.messages.entries()) {
        const m = message as { role?: unknown; content?: unknown };
        if (m.role !== 'system' && m.role !== 'user' && m.role !== 'assistant' && m.role !== 'tool') {
            return { ok: false, message: `messages[${index}].role is not a supported role.` };
        }
        const toolTurnProblem = validateToolTurn(m, `messages[${index}]`, callIds);
        if (toolTurnProblem) return { ok: false, message: toolTurnProblem };
        if (typeof m.content === 'string') continue;
        if (!Array.isArray(m.content) || m.content.length === 0) {
            return { ok: false, message: `messages[${index}].content must be a string or a non-empty array of parts.` };
        }
        for (const [partIndex, raw] of m.content.entries()) {
            const part = raw as { type?: unknown; text?: unknown; mimeType?: unknown; data?: unknown };
            const where = `messages[${index}].content[${partIndex}]`;
            if (part.type === 'text') {
                if (typeof part.text !== 'string') return { ok: false, message: `${where}.text must be a string.` };
                continue;
            }
            if (part.type !== 'image') return { ok: false, message: `${where}.type must be "text" or "image".` };
            // Providers that accept images accept them from the user turn only.
            if (m.role !== 'user')
                return { ok: false, message: `${where}: images are only accepted in user messages.` };
            if (
                typeof part.mimeType !== 'string' ||
                !(AI_IMAGE_MIME_TYPES as readonly string[]).includes(part.mimeType)
            ) {
                return { ok: false, message: `${where}.mimeType must be one of ${AI_IMAGE_MIME_TYPES.join(', ')}.` };
            }
            if (typeof part.data !== 'string' || !BASE64.test(part.data) || part.data.length % 4 !== 0) {
                return { ok: false, message: `${where}.data must be standard base64 with no "data:" prefix.` };
            }
            const bytes = base64DecodedBytes(part.data);
            if (bytes > AI_CONTENT_LIMITS.imageBytes) {
                return {
                    ok: false,
                    message: `${where} is ${bytes} bytes; the limit is ${AI_CONTENT_LIMITS.imageBytes}.`,
                };
            }
            images += 1;
            imageBytes += bytes;
        }
    }
    // Tool turns travel WITH their tools. Anthropic's loop sends "the same `tools`" on every
    // request, and no provider documents a tool history without them as valid.
    if (input.tools === undefined && hasToolTurns(input.messages as AiMessage[])) {
        return { ok: false, message: 'A history with tool calls or tool results must be sent with its tools.' };
    }
    if (images > AI_CONTENT_LIMITS.images) {
        return { ok: false, message: `${images} images; the limit is ${AI_CONTENT_LIMITS.images} per request.` };
    }
    if (imageBytes > AI_CONTENT_LIMITS.totalImageBytes) {
        return {
            ok: false,
            message: `Images total ${imageBytes} bytes; the limit is ${AI_CONTENT_LIMITS.totalImageBytes} per request.`,
        };
    }

    if (input.responseFormat !== undefined) {
        const format = input.responseFormat as { type?: unknown; schema?: unknown; name?: unknown; strict?: unknown };
        if (format === null || typeof format !== 'object' || format.type !== 'json') {
            return { ok: false, message: 'responseFormat.type must be "json".' };
        }
        if (format.strict !== undefined && typeof format.strict !== 'boolean') {
            return { ok: false, message: 'responseFormat.strict must be a boolean.' };
        }
        if (format.strict === true && format.schema === undefined) {
            return { ok: false, message: 'responseFormat.strict requires a schema to enforce.' };
        }
        if (format.name !== undefined && (typeof format.name !== 'string' || !SCHEMA_NAME.test(format.name))) {
            return { ok: false, message: 'responseFormat.name must match ^[a-zA-Z0-9_-]{1,64}$.' };
        }
        if (format.schema !== undefined) {
            const schema = format.schema as { type?: unknown } | null;
            if (schema === null || typeof schema !== 'object' || Array.isArray(schema) || schema.type !== 'object') {
                return { ok: false, message: 'responseFormat.schema must be a JSON Schema with type "object".' };
            }
        }
    }
    return { ok: true };
}

/**
 * Parse a model's JSON reply into an object, or `undefined` when it is not one.
 *
 * Tolerates exactly one thing: a single Markdown code fence around the payload, which models
 * add when JSON is instructed rather than enforced. It does NOT hunt for the first `{` in
 * surrounding prose — a reply that needs that is not the JSON that was asked for, and
 * "repairing" it hides a model that is ignoring the instruction.
 */
export function parseJsonObject(text: string): Record<string, unknown> | undefined {
    let body = text.trim();
    const fenced = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i.exec(body);
    if (fenced) body = fenced[1]!.trim();
    try {
        const parsed: unknown = JSON.parse(body);
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : undefined;
    } catch {
        return undefined;
    }
}
