// ============================================================
// @ottabase/ottaai/transports — provider wire dialects
// ============================================================
// Request body, response shape and stream frames, per dialect. Split out from the
// gateway adapter because ROUTING AND DIALECT ARE DIFFERENT AXES: Groq shares
// OpenAI's dialect but not its path; Anthropic and Google differ on both.
//
// Every function here is PURE and synchronous, which is what makes the wire
// contract testable without a network or a fake fetch — see
// `__tests__/gateway-wire.test.ts`.
//
// SCOPE: chat completion with text and inline-image input, text or JSON output.
// How each dialect spells an image part and a JSON request is decided HERE; WHETHER
// a route may receive them is the route's `GatewayRouteSupport` (see `./providers`),
// which the gateway adapter checks before this file is ever reached.
// ============================================================

import {
    messageText,
    parseToolArguments,
    type AiContentPart,
    type AiMessage,
    type AiResponseFormat,
    type AiToolCall,
    type AiToolChoice,
} from '../content';
import type { AiCallOptions, AiCallResult, AiFinishReason, AiStreamEvent } from '../resolver/transport';
import type { GatewayRouteSupport, GatewayWire } from './providers';

/**
 * Fields the transport owns. `extra` may never set them — see `buildBody`.
 *
 * The output-format fields are here because `responseFormat` owns them: an `extra` that set
 * `response_format` would silently override (or contradict) the JSON tier the caller asked
 * for. The tool fields (`tools`, `tool_choice`, Gemini `toolConfig`) are owned by
 * `AiCallOptions.tools` / `toolChoice` the same way. Both output-budget spellings are here
 * because `maxTokens` owns them.
 *
 * Anthropic's `system` is NOT reserved: a caller may pass system BLOCKS through `extra.system`
 * (e.g. with `cache_control` for prompt caching), and the Anthropic builder MERGES them after
 * the system messages instead of letting either side drop the other.
 */
const RESERVED_BODY_KEYS = [
    'model',
    'messages',
    'stream',
    'contents',
    'system_instruction',
    'systemInstruction',
    'response_format',
    'output_config',
    'output_format',
    'tools',
    'tool_choice',
    'toolConfig',
    'tool_config',
    'max_tokens',
    'max_completion_tokens',
] as const;

/** Gemini output-format keys inside `generationConfig`, owned by `responseFormat` likewise. */
const RESERVED_GENERATION_CONFIG_KEYS = [
    'responseMimeType',
    'response_mime_type',
    'responseSchema',
    'response_schema',
    'responseJsonSchema',
    'response_json_schema',
    '_responseJsonSchema',
    'responseFormat',
    'response_format',
    'maxOutputTokens',
    'max_output_tokens',
];

export interface BuildBodyInput {
    wire: GatewayWire;
    /** Bare model id, or null when the provider carries it in the path (Google, Azure). */
    model: string | null;
    options: AiCallOptions;
    stream: boolean;
    /** What this route accepts — decides HOW a JSON request is spelled. */
    support: GatewayRouteSupport;
    /** Output-budget field on the OpenAI wire. Default `max_tokens`; OpenAI itself uses `max_completion_tokens`. */
    maxTokensField?: 'max_tokens' | 'max_completion_tokens';
}

/**
 * Build the request body for a dialect.
 *
 * `extra` IS SPREAD FIRST, ON PURPOSE. Spreading it last lets a caller overwrite `messages`,
 * `model` or `stream` — and the URL was already chosen from those same values, so the
 * request would be routed for one call and bodied for another. Provider-specific knobs
 * (`top_p`, `stop`, …) still pass through untouched; only the fields the transport is
 * responsible for are protected.
 */
export function buildBody(input: BuildBodyInput): Record<string, unknown> {
    const { wire, model, options, stream, support } = input;
    const extra = sanitizeExtra(options.extra);
    const json = options.responseFormat ? planJson(options.responseFormat, support) : null;
    const messages = json?.instruction ? withSystemInstruction(options.messages, json.instruction) : options.messages;

    if (wire === 'anthropic') return buildAnthropicBody(model, messages, options, stream, extra, json);
    if (wire === 'google') return buildGoogleBody(messages, options, extra, json);
    return buildOpenAiBody(model, messages, options, stream, extra, json, input.maxTokensField ?? 'max_tokens');
}

/** Strip the fields the transport owns, so `extra` cannot fight the URL or the JSON tier. */
function sanitizeExtra(extra: Record<string, unknown> | undefined): Record<string, unknown> {
    if (!extra) return {};
    const clean = { ...extra };
    for (const key of RESERVED_BODY_KEYS) delete clean[key];
    return clean;
}

// ---------------------------------------------------------------------------
// JSON output
// ---------------------------------------------------------------------------

/**
 * How one call's JSON request is spelled on one route.
 *
 *  • `enforced` — the provider enforces `schema` (strict tier, route supports it).
 *  • `object`   — the provider's JSON mode: valid JSON, schema not enforced.
 *  • `instructed` — no native support at all; the system instruction is the whole mechanism,
 *    and the instrumented client's parse is the only check.
 *
 * The SYSTEM INSTRUCTION IS ADDED IN EVERY MODE. OpenAI, DeepSeek, Groq and Mistral all
 * require the prompt itself to ask for JSON when JSON mode is on (OpenAI's spec warns of "an
 * unending stream of whitespace" otherwise), and it is the only mechanism on an instructed
 * route. It carries the schema whenever the provider is not enforcing it.
 */
export interface JsonPlan {
    mode: 'enforced' | 'object' | 'instructed';
    format: AiResponseFormat;
    instruction: string;
}

export function planJson(format: AiResponseFormat, support: GatewayRouteSupport): JsonPlan {
    const mode: JsonPlan['mode'] =
        format.strict && format.schema && support.jsonSchema
            ? 'enforced'
            : support.jsonObject
              ? 'object'
              : 'instructed';
    const lines = ['Respond with a single JSON object and nothing else — no prose, no Markdown code fences.'];
    if (format.schema && mode !== 'enforced') {
        lines.push(`The object must conform to this JSON Schema:\n${JSON.stringify(format.schema)}`);
    }
    return { mode, format, instruction: lines.join('\n') };
}

/** Prepend the JSON instruction as the FIRST system message, ahead of the caller's own. */
function withSystemInstruction(messages: AiMessage[], instruction: string): AiMessage[] {
    return [{ role: 'system', content: instruction }, ...messages];
}

// ---------------------------------------------------------------------------
// Dialects
// ---------------------------------------------------------------------------

/** OpenAI-shaped content: a string stays a string; parts become `text` / `image_url` parts. */
function openAiContent(content: AiMessage['content']): unknown {
    if (typeof content === 'string') return content;
    return content.map((part: AiContentPart) =>
        part.type === 'text'
            ? { type: 'text', text: part.text }
            : // Data URL, not a hosted URL — see `AiContentPart`. `detail` is left to the
              // provider default: its accepted values differ across OpenAI, Azure and Groq.
              { type: 'image_url', image_url: { url: `data:${part.mimeType};base64,${part.data}` } },
    );
}

/**
 * One OpenAI-shaped message, tool turns included.
 *
 * Tool calls: developers.openai.com/api/reference/resources/chat, the same shape on Groq
 * (console.groq.com/docs/tool-use), Mistral (docs.mistral.ai/api/endpoint/chat) and Azure
 * (Azure/azure-rest-api-specs OpenAIInference stable), all checked 2026-12-08.
 *  • the assistant turn carries `content: null` (not omitted: some schemas require the key and
 *    every provider here accepts null) and `tool_calls` whose `arguments` is a JSON STRING;
 *  • a result is `{ role: 'tool', tool_call_id, content }`, with NO `name` (OpenAI's tool
 *    message has none; it is optional elsewhere).
 */
function openAiMessage(m: AiMessage): Record<string, unknown> {
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: messageText(m.content) };
    if (m.role === 'assistant' && m.toolCalls?.length) {
        return {
            role: 'assistant',
            content: messageText(m.content) || null,
            tool_calls: m.toolCalls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: JSON.stringify(call.arguments) },
            })),
        };
    }
    return {
        role: m.role,
        content: openAiContent(m.content),
        ...(m.name !== undefined ? { name: m.name } : {}),
    };
}

function buildOpenAiBody(
    model: string | null,
    messages: AiMessage[],
    options: AiCallOptions,
    stream: boolean,
    extra: Record<string, unknown>,
    json: JsonPlan | null,
    maxTokensField: 'max_tokens' | 'max_completion_tokens',
): Record<string, unknown> {
    return {
        ...extra,
        ...(model ? { model } : {}),
        messages: messages.map(openAiMessage),
        // Picked by name, never spread: an MCP descriptor's `title` / `annotations` stay home.
        ...(options.tools
            ? {
                  tools: options.tools.map((tool) => ({
                      type: 'function',
                      function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
                  })),
              }
            : {}),
        ...(options.tools && options.toolChoice
            ? {
                  tool_choice:
                      typeof options.toolChoice === 'string'
                          ? options.toolChoice
                          : { type: 'function', function: { name: options.toolChoice.name } },
              }
            : {}),
        ...(options.maxTokens !== undefined ? { [maxTokensField]: options.maxTokens } : {}),
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
        ...(json?.mode === 'enforced'
            ? {
                  response_format: {
                      type: 'json_schema',
                      json_schema: { name: json.format.name ?? 'response', schema: json.format.schema, strict: true },
                  },
              }
            : json?.mode === 'object'
              ? { response_format: { type: 'json_object' } }
              : {}),
        ...(stream
            ? {
                  stream: true,
                  // UNCONDITIONAL, NOT CALLER-OPT-IN. OpenAI-shaped providers report NO
                  // token usage on streamed responses by default; metering built and tested
                  // against the non-streaming path otherwise reports ZERO tokens for every
                  // streamed call — and streaming is the user-facing path, so that is most of
                  // the traffic. The dashboards do not error; they confidently report a
                  // fraction of reality.
                  stream_options: { include_usage: true },
              }
            : {}),
    };
}

/** Anthropic content: `text` blocks and base64 `image` blocks. */
function anthropicContent(content: AiMessage['content']): unknown {
    if (typeof content === 'string') return content;
    return content.map((part: AiContentPart) =>
        part.type === 'text'
            ? { type: 'text', text: part.text }
            : { type: 'image', source: { type: 'base64', media_type: part.mimeType, data: part.data } },
    );
}

function buildAnthropicBody(
    model: string | null,
    messages: AiMessage[],
    options: AiCallOptions,
    stream: boolean,
    extra: Record<string, unknown>,
    json: JsonPlan | null,
): Record<string, unknown> {
    const { system: extraSystem, ...rest } = extra;
    const system = mergeAnthropicSystem(
        messages
            .filter((m) => m.role === 'system')
            .map((m) => messageText(m.content))
            .join('\n'),
        extraSystem,
    );

    return {
        ...rest,
        ...(model ? { model } : {}),
        ...(system ? { system } : {}),
        messages: anthropicMessages(messages),
        ...(options.tools
            ? {
                  tools: options.tools.map((tool) => ({
                      name: tool.name,
                      description: tool.description,
                      input_schema: tool.inputSchema,
                  })),
              }
            : {}),
        ...(options.tools && options.toolChoice ? { tool_choice: anthropicToolChoice(options.toolChoice) } : {}),
        // REQUIRED by Anthropic, so a call with no budget (and a task with none) still gets one.
        max_tokens: options.maxTokens ?? 1024,
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
        // Structured outputs, GA with no beta header. Anthropic has no schema-less JSON mode,
        // so the default tier is instructed only. NOT forced tool use: a forced `tool_choice`
        // is refused outright by some current Claude models (Opus 5.5, Sonnet 5.5, Fable/Mythos 5.x) and with
        // extended thinking on the rest (platform.claude.com/docs/en/api/errors), and
        // assistant prefill is gone from 4.6 onwards.
        ...(json?.mode === 'enforced'
            ? { output_config: { format: { type: 'json_schema', schema: json.format.schema } } }
            : {}),
        ...(stream ? { stream: true } : {}),
    };
}

/**
 * Anthropic turns, tool turns included.
 *
 * platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls (checked 2026-12-08):
 *  • an assistant tool turn is replayed "unchanged": its `replay` copy when it has one (Claude
 *    5.x thinks by default, and the signed thinking blocks must come back), otherwise its text
 *    and `tool_use` blocks rebuilt from `toolCalls`;
 *  • results are `tool_result` blocks in the NEXT user message, all of one turn's results in
 *    that ONE message, before any text. Consecutive tool messages are merged here for that.
 */
function anthropicMessages(messages: AiMessage[]): Array<{ role: string; content: unknown }> {
    const out: Array<{ role: string; content: unknown }> = [];
    let results: Array<Record<string, unknown>> | null = null;
    for (const m of messages) {
        if (m.role === 'system') continue;
        if (m.role === 'tool') {
            const block = {
                type: 'tool_result',
                tool_use_id: m.toolCallId,
                content: messageText(m.content),
                ...(m.isError ? { is_error: true } : {}),
            };
            if (!results) {
                results = [];
                out.push({ role: 'user', content: results });
            }
            results.push(block);
            continue;
        }
        results = null;
        if (m.role === 'assistant' && m.replay?.wire === 'anthropic') {
            out.push({ role: 'assistant', content: m.replay.content });
        } else if (m.role === 'assistant' && m.toolCalls?.length) {
            const text = messageText(m.content);
            out.push({
                role: 'assistant',
                content: [
                    // An empty text block is a 400.
                    ...(text ? [{ type: 'text', text }] : []),
                    ...m.toolCalls.map((call) => ({
                        type: 'tool_use',
                        id: call.id,
                        name: call.name,
                        input: call.arguments,
                    })),
                ],
            });
        } else {
            out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: anthropicContent(m.content) });
        }
    }
    return out;
}

/**
 * platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools ("Forcing tool use"):
 * `auto`, `any`, `tool` + name, `none`. `required` is Anthropic's `any`.
 */
function anthropicToolChoice(choice: AiToolChoice): Record<string, unknown> {
    if (typeof choice !== 'string') return { type: 'tool', name: choice.name };
    return { type: choice === 'required' ? 'any' : choice };
}

/**
 * Anthropic `system`: the system messages (JSON instruction first), then whatever the caller
 * passed in `extra.system`.
 *
 * A BLOCK ARRAY is kept as blocks — that is how prompt caching is expressed (`cache_control`
 * on a block), and flattening it to a string would silently disable the cache. The messages'
 * text becomes a leading text block. A string is appended. Anything else is dropped.
 */
function mergeAnthropicSystem(text: string, extraSystem: unknown): string | unknown[] | undefined {
    if (Array.isArray(extraSystem)) {
        return text ? [{ type: 'text', text }, ...extraSystem] : extraSystem.length ? extraSystem : undefined;
    }
    const parts = [text, typeof extraSystem === 'string' ? extraSystem : ''].filter(Boolean);
    return parts.length ? parts.join('\n') : undefined;
}

/**
 * Gemini parts: `{ text }` and `{ inlineData }`.
 *
 * CAMELCASE, as the v1 discovery document names every field. Proto-JSON also accepts
 * snake_case, but the discovery document carries a deprecated `_responseJsonSchema` beside
 * `responseJsonSchema`, so snake_case names are not guaranteed to map to the field meant.
 */
function googleParts(content: AiMessage['content']): Array<Record<string, unknown>> {
    if (typeof content === 'string') return [{ text: content }];
    return content.map((part: AiContentPart) =>
        part.type === 'text' ? { text: part.text } : { inlineData: { mimeType: part.mimeType, data: part.data } },
    );
}

/**
 * Gemini's `generateContent` body.
 *
 * The model id is NOT here — it is a path segment (see the `google-ai-studio` adapter), so
 * putting it in the body too is at best ignored and at worst a 400.
 */
function buildGoogleBody(
    messages: AiMessage[],
    options: AiCallOptions,
    extra: Record<string, unknown>,
    json: JsonPlan | null,
): Record<string, unknown> {
    // `systemInstruction` is "currently text only" on v1 — image parts never reach it, because
    // `validateCallContent` refuses images outside user turns.
    const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => messageText(m.content))
        .join('\n');

    // Gemini rejects consecutive turns with the same role, which a `[user, user]` history
    // (perfectly legal in this package's call options) would otherwise produce.
    const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];
    for (const message of messages) {
        if (message.role === 'system') continue;
        const role = message.role === 'assistant' ? 'model' : 'user';
        const parts = googleTurnParts(message, messages);
        const last = contents[contents.length - 1];
        if (last && last.role === role) {
            last.parts.push(...parts);
            continue;
        }
        contents.push({ role, parts });
    }

    const callerConfig =
        typeof extra.generationConfig === 'object' && extra.generationConfig !== null
            ? { ...(extra.generationConfig as Record<string, unknown>) }
            : {};
    for (const key of RESERVED_GENERATION_CONFIG_KEYS) delete callerConfig[key];

    const generationConfig: Record<string, unknown> = {
        ...callerConfig,
        ...(options.maxTokens !== undefined ? { maxOutputTokens: options.maxTokens } : {}),
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
        // Default tier: JSON mode. Strict tier: `responseFormat`, the ONLY non-deprecated schema
        // field on v1 (`responseSchema` and `responseJsonSchema` are both "Deprecated. Use
        // response_format instead"). It takes a standard JSON Schema. Never both styles at once.
        ...(json?.mode === 'object' ? { responseMimeType: 'application/json' } : {}),
        ...(json?.mode === 'enforced'
            ? { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: json.format.schema } } }
            : {}),
    };

    const rest = { ...extra };
    delete rest.generationConfig;

    return {
        ...rest,
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents,
        // `parametersJsonSchema` takes standard JSON Schema (`additionalProperties`, `$ref`);
        // `parameters` is an OpenAPI subset without them, and the two are mutually exclusive.
        ...(options.tools
            ? {
                  tools: [
                      {
                          functionDeclarations: options.tools.map((tool) => ({
                              name: tool.name,
                              description: tool.description,
                              parametersJsonSchema: tool.inputSchema,
                          })),
                      },
                  ],
              }
            : {}),
        ...(options.tools && options.toolChoice
            ? { toolConfig: { functionCallingConfig: googleCallingConfig(options.toolChoice) } }
            : {}),
        ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    };
}

/**
 * Ids Gemini did not send are synthesised under this prefix, and never sent back: a
 * `functionCall.id` the model never issued is not something to bet a 400 on.
 */
const SYNTHETIC_GOOGLE_CALL_ID = 'ottaai-call-';

/**
 * One message as Gemini parts, tool turns included.
 *
 * Gemini function calling on v1 (generativelanguage.googleapis.com/$discovery/rest?version=v1,
 * revision 20261207, and aistudio.google.com/docs/function-calling?generate-content=true,
 * checked 2026-12-08):
 *  • a model tool turn is its `replay` parts when it has them: Gemini 3+ returns a
 *    `thoughtSignature` on the first functionCall part and 400s if it is not sent back;
 *    otherwise `functionCall { name, args, id }` parts rebuilt from `toolCalls`;
 *  • a result is a `functionResponse { name, response, id }` part in a `user` turn, where
 *    `response` must be an OBJECT: `{ result }`, or `{ error }` for a failure.
 */
function googleTurnParts(message: AiMessage, all: AiMessage[]): Array<Record<string, unknown>> {
    if (message.role === 'tool') {
        const id = message.toolCallId ?? '';
        const name = message.name ?? all.flatMap((m) => m.toolCalls ?? []).find((call) => call.id === id)?.name;
        const text = messageText(message.content);
        return [
            {
                functionResponse: {
                    name,
                    response: message.isError ? { error: text } : { result: text },
                    ...googleCallId(id),
                },
            },
        ];
    }
    if (message.role === 'assistant' && message.replay?.wire === 'google' && Array.isArray(message.replay.content)) {
        return message.replay.content as Array<Record<string, unknown>>;
    }
    if (message.role === 'assistant' && message.toolCalls?.length) {
        const text = messageText(message.content);
        return [
            ...(text ? [{ text }] : []),
            ...message.toolCalls.map((call) => ({
                functionCall: { name: call.name, args: call.arguments, ...googleCallId(call.id) },
            })),
        ];
    }
    return googleParts(message.content);
}

function googleCallId(id: string): { id?: string } {
    return id && !id.startsWith(SYNTHETIC_GOOGLE_CALL_ID) ? { id } : {};
}

/** v1 `FunctionCallingConfig.mode`: AUTO, ANY, NONE. `allowedFunctionNames` only with ANY. */
function googleCallingConfig(choice: AiToolChoice): Record<string, unknown> {
    if (typeof choice !== 'string') return { mode: 'ANY', allowedFunctionNames: [choice.name] };
    return { mode: choice === 'required' ? 'ANY' : choice.toUpperCase() };
}

// ---------------------------------------------------------------------------
// Response normalisation
// ---------------------------------------------------------------------------

/** Normalise a non-streamed provider payload into the package's own result shape. */
export function normalizeResult(
    wire: GatewayWire,
    payload: Record<string, unknown>,
    provider: string,
    fallbackModel: string | null,
): AiCallResult {
    if (wire === 'anthropic') {
        const content = payload.content as
            | Array<{ type?: string; text?: string; id?: string; name?: string; input?: unknown }>
            | undefined;
        const usage = payload.usage as { input_tokens?: number; output_tokens?: number } | undefined;
        const stop = payload.stop_reason;
        const calls = collectToolCalls(
            (content ?? [])
                .filter((block) => block.type === 'tool_use')
                .map((block) => ({ id: block.id, name: block.name, args: block.input })),
            // "the truncated response contains an incomplete tool use block" (handling-stop-reasons).
            stop === 'max_tokens',
        );
        return {
            text: (content ?? []).map((block) => (block.type === 'text' ? (block.text ?? '') : '')).join(''),
            ...calls,
            finishReason: finishReasonOf(calls, stop === 'max_tokens', stop === 'end_turn' || stop === 'stop_sequence'),
            // The whole content array, thinking blocks and signatures included, for the next turn.
            ...(calls.toolCalls || calls.invalidToolCalls ? { replay: { wire, content } } : {}),
            tokens: usage ? { input: usage.input_tokens ?? 0, output: usage.output_tokens ?? 0 } : null,
            model: (payload.model as string) ?? fallbackModel ?? '',
            provider,
            raw: payload,
        };
    }

    if (wire === 'google') {
        const candidates = payload.candidates as
            | Array<{
                  content?: {
                      parts?: Array<{ text?: string; functionCall?: { id?: string; name?: string; args?: unknown } }>;
                  };
                  finishReason?: string;
              }>
            | undefined;
        const usage = payload.usageMetadata as
            | { promptTokenCount?: number; candidatesTokenCount?: number; cachedContentTokenCount?: number }
            | undefined;
        const parts = candidates?.[0]?.content?.parts ?? [];
        const reason = candidates?.[0]?.finishReason;
        const raw = parts
            .filter((part) => part.functionCall)
            .map((part): { id: string; name?: string; args: unknown } => ({
                // Unique, so ids from different steps never collide in one transcript.
                id: part.functionCall!.id ?? `${SYNTHETIC_GOOGLE_CALL_ID}${crypto.randomUUID()}`,
                name: part.functionCall!.name,
                args: part.functionCall!.args ?? {},
            }));
        // MALFORMED_FUNCTION_CALL can arrive with no functionCall part at all; it must not read
        // as an empty final answer.
        if (reason === 'MALFORMED_FUNCTION_CALL' && raw.length === 0) {
            raw.push({ id: '', name: '(malformed function call)', args: undefined });
        }
        const calls = collectToolCalls(raw, reason === 'MAX_TOKENS');
        return {
            text: googleText(candidates),
            ...calls,
            // Gemini reports a function call as STOP; the parts are what say it.
            finishReason: finishReasonOf(calls, reason === 'MAX_TOKENS', reason === 'STOP'),
            // The model parts verbatim: they carry the thoughtSignature Gemini 3 requires back.
            ...(calls.toolCalls || calls.invalidToolCalls ? { replay: { wire, content: parts } } : {}),
            tokens: usage
                ? {
                      input: usage.promptTokenCount ?? 0,
                      output: usage.candidatesTokenCount ?? 0,
                      ...(usage.cachedContentTokenCount !== undefined ? { cached: usage.cachedContentTokenCount } : {}),
                  }
                : null,
            // Gemini echoes the model as `modelVersion`, not `model`.
            model: (payload.modelVersion as string) ?? fallbackModel ?? '',
            provider,
            raw: payload,
        };
    }

    const choices = payload.choices as
        | Array<{
              message?: {
                  content?: string | null;
                  tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: unknown } }>;
              };
              finish_reason?: string;
          }>
        | undefined;
    const usage = payload.usage as
        | { prompt_tokens?: number; completion_tokens?: number; cached_tokens?: number }
        | undefined;
    const reason = choices?.[0]?.finish_reason;
    const calls = collectToolCalls(
        (choices?.[0]?.message?.tool_calls ?? []).map((call) => ({
            id: call.id,
            name: call.function?.name,
            // A JSON string on OpenAI; Mistral may send an object.
            args: call.function?.arguments,
        })),
        reason === 'length' || reason === 'model_length',
    );
    return {
        text: choices?.[0]?.message?.content ?? '',
        ...calls,
        finishReason: finishReasonOf(calls, reason === 'length' || reason === 'model_length', reason === 'stop'),
        tokens: usage
            ? {
                  input: usage.prompt_tokens ?? 0,
                  output: usage.completion_tokens ?? 0,
                  ...(usage.cached_tokens !== undefined ? { cached: usage.cached_tokens } : {}),
              }
            : null,
        model: (payload.model as string) ?? fallbackModel ?? '',
        provider,
        raw: payload,
    };
}

/**
 * Parse raw calls; a call whose arguments are not an object goes to `invalidToolCalls`.
 *
 * `truncated`: the reply hit its output budget, so EVERY call is suspect, even one whose
 * arguments happen to parse. A cut-off call must never be executed.
 */
function collectToolCalls(
    raw: Array<{ id?: string; name?: string; args: unknown }>,
    truncated: boolean,
): Pick<AiCallResult, 'toolCalls' | 'invalidToolCalls'> {
    const toolCalls: AiToolCall[] = [];
    const invalidToolCalls: Array<{ id: string; name: string }> = [];
    for (const call of raw) {
        const id = call.id ?? '';
        const name = call.name ?? '';
        const args = parseToolArguments(call.args);
        if (args && id && name && !truncated) toolCalls.push({ id, name, arguments: args });
        else invalidToolCalls.push({ id, name });
    }
    return {
        ...(toolCalls.length ? { toolCalls } : {}),
        ...(invalidToolCalls.length ? { invalidToolCalls } : {}),
    };
}

function finishReasonOf(calls: Pick<AiCallResult, 'toolCalls'>, length: boolean, stop: boolean): AiFinishReason {
    if (calls.toolCalls?.length) return 'tool_calls';
    return length ? 'length' : stop ? 'stop' : 'other';
}

function googleText(candidates: Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined): string {
    return (candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');
}

// ---------------------------------------------------------------------------
// Stream frames
// ---------------------------------------------------------------------------

export interface WireStreamReader {
    /** Translate one decoded SSE payload object into typed events. */
    handle(parsed: Record<string, unknown>): AiStreamEvent[];
    /** The model the provider reported, once it has reported one. */
    model(): string | undefined;
}

/**
 * A per-stream frame translator.
 *
 * STATEFUL BY NECESSITY: Anthropic reports input tokens ONCE, in `message_start`, and output
 * tokens later in `message_delta`. A stateless translator that emits usage only from
 * `message_delta` reports zero prompt tokens for every streamed Anthropic call — dashboards
 * do not error, they just under-report.
 */
export function createStreamReader(wire: GatewayWire): WireStreamReader {
    let model: string | undefined;
    let anthropicInputTokens = 0;

    return {
        model: () => model,

        handle(parsed) {
            const events: AiStreamEvent[] = [];

            if (typeof parsed.model === 'string') model = parsed.model;
            if (typeof parsed.modelVersion === 'string') model = parsed.modelVersion;

            if (wire === 'anthropic') {
                const type = parsed.type as string | undefined;
                if (type === 'message_start') {
                    const message = parsed.message as { model?: string; usage?: { input_tokens?: number } } | undefined;
                    if (typeof message?.model === 'string') model = message.model;
                    anthropicInputTokens = message?.usage?.input_tokens ?? 0;
                } else if (type === 'content_block_delta') {
                    const delta = parsed.delta as { text?: string } | undefined;
                    if (delta?.text) events.push({ type: 'delta', text: delta.text });
                } else if (type === 'message_delta') {
                    const usage = parsed.usage as { output_tokens?: number } | undefined;
                    if (usage) {
                        events.push({
                            type: 'usage',
                            tokens: { input: anthropicInputTokens, output: usage.output_tokens ?? 0 },
                        });
                    }
                }
                return events;
            }

            if (wire === 'google') {
                const usage = parsed.usageMetadata as
                    | { promptTokenCount?: number; candidatesTokenCount?: number; cachedContentTokenCount?: number }
                    | undefined;
                if (usage) {
                    // Gemini's usageMetadata is CUMULATIVE per frame, and the instrumented
                    // client keeps the last value, so emitting on every frame is correct.
                    events.push({
                        type: 'usage',
                        tokens: {
                            input: usage.promptTokenCount ?? 0,
                            output: usage.candidatesTokenCount ?? 0,
                            ...(usage.cachedContentTokenCount !== undefined
                                ? { cached: usage.cachedContentTokenCount }
                                : {}),
                        },
                    });
                }
                const candidates = parsed.candidates as
                    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
                    | undefined;
                const text = googleText(candidates);
                if (text) events.push({ type: 'delta', text });
                return events;
            }

            const usage = parsed.usage as
                | { prompt_tokens?: number; completion_tokens?: number; cached_tokens?: number }
                | undefined;
            if (usage) {
                events.push({
                    type: 'usage',
                    tokens: {
                        input: usage.prompt_tokens ?? 0,
                        output: usage.completion_tokens ?? 0,
                        ...(usage.cached_tokens !== undefined ? { cached: usage.cached_tokens } : {}),
                    },
                });
            }
            const choices = parsed.choices as Array<{ delta?: { content?: string } }> | undefined;
            const text = choices?.[0]?.delta?.content;
            if (text) events.push({ type: 'delta', text });
            return events;
        },
    };
}
