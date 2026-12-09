// ============================================================
// Tool calling: the provider-NEUTRAL half.
//
// The wire half (how each provider spells tools, calls and results) is asserted
// literally in `gateway-wire.test.ts`. This file covers what every transport
// shares: validation, the capability declaration rule, the tool-call guarantee,
// the stream refusal, and `runWithTools` over the mock transport.
// ============================================================

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    capabilitiesForCall,
    parseToolArguments,
    validateCallContent,
    type AiMessage,
    type AiToolDefinition,
} from '../content';
import { encryptSecret } from '../crypto';
import { createProviderRegistry } from '../registry';
import { createAiProvisioning, createInstrumentedClient, type AiProvisioning } from '../resolver';
import { assistantTurn, runWithTools, type AiCompleteResult } from '../tools';
import type { AiTenancyTuple, CredentialRecord, PlatformAiConfig } from '../types';
import {
    createMemoryStore,
    createMockTransport,
    createTestKeyring,
    credentialFixture,
    resetFixtureCounter,
    type MemoryStore,
    type MockTransport,
} from '../testing';

const TOOL: AiToolDefinition = {
    name: 'get_weather',
    description: 'Weather for a city',
    inputSchema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
};
const CALL = { id: 'call_1', name: 'get_weather', arguments: { city: 'Paris' } };
const ASK: AiMessage[] = [{ role: 'user', content: 'weather in Paris?' }];

beforeEach(() => resetFixtureCounter());

describe('tool validation at the boundary', () => {
    const check = (input: Record<string, unknown>) => validateCallContent({ messages: ASK, ...input });

    it('accepts a valid list, and tolerates the extra keys an MCP descriptor carries', () => {
        expect(check({ tools: [{ ...TOOL, title: 'Weather', annotations: { readOnlyHint: true } }] })).toEqual({
            ok: true,
        });
        expect(check({ tools: [TOOL], toolChoice: { name: 'get_weather' } })).toEqual({ ok: true });
    });

    it.each([
        ['an empty list', { tools: [] }],
        ['a bad name', { tools: [{ ...TOOL, name: 'get weather' }] }],
        ['a name over 64 chars', { tools: [{ ...TOOL, name: 'a'.repeat(65) }] }],
        ['duplicate names', { tools: [TOOL, TOOL] }],
        ['a missing description', { tools: [{ name: 'x', inputSchema: TOOL.inputSchema }] }],
        ['an array-rooted schema', { tools: [{ ...TOOL, inputSchema: { type: 'array' } }] }],
        ['too many tools', { tools: Array.from({ length: 129 }, (_, i) => ({ ...TOOL, name: `t${i}` })) }],
        ['toolChoice without tools', { toolChoice: 'auto' }],
        ['toolChoice naming an unlisted tool', { tools: [TOOL], toolChoice: { name: 'other' } }],
        ['toolChoice that is not a known value', { tools: [TOOL], toolChoice: 'any' }],
        ['tools with responseFormat', { tools: [TOOL], responseFormat: { type: 'json' } }],
    ])('refuses %s', (_name, input) => {
        expect(check(input).ok).toBe(false);
    });

    it('requires every tool result to answer an EARLIER assistant call', () => {
        const turn = (toolCallId: string): AiMessage[] => [
            ...ASK,
            { role: 'assistant', content: '', toolCalls: [CALL] },
            { role: 'tool', toolCallId, content: '18C' },
        ];
        const tools = [TOOL];
        expect(validateCallContent({ messages: turn('call_1'), tools }).ok).toBe(true);
        expect(validateCallContent({ messages: turn('call_2'), tools }).ok).toBe(false);
        // A result BEFORE its call does not answer it.
        expect(
            validateCallContent({
                messages: [{ role: 'tool', toolCallId: 'call_1', content: 'x' }, ...turn('call_1')],
                tools,
            }).ok,
        ).toBe(false);
        // Tool turns travel with their tools.
        expect(validateCallContent({ messages: turn('call_1') })).toMatchObject({
            ok: false,
            message: expect.stringMatching(/must be sent with its tools/),
        });
    });

    it('refuses tool fields on the wrong roles and non-string tool results', () => {
        const bad: AiMessage[][] = [
            [{ role: 'user', content: 'hi', toolCalls: [CALL] }],
            [{ role: 'user', content: 'hi', toolCallId: 'call_1' }],
            [{ role: 'user', content: 'hi', replay: { wire: 'anthropic', content: [] } }],
            [
                { role: 'assistant', content: '', toolCalls: [CALL] },
                { role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: 'x' }] },
            ],
            [{ role: 'assistant', content: '', toolCalls: [{ ...CALL, arguments: '{"city":"Paris"}' as never }] }],
        ];
        for (const messages of bad) expect(validateCallContent({ messages }).ok).toBe(false);
    });
});

describe('tool helpers', () => {
    it('needs `tools` for a tool list OR tool-shaped history', () => {
        expect(capabilitiesForCall({ messages: ASK })).toEqual([]);
        expect(capabilitiesForCall({ messages: ASK, tools: [TOOL] })).toEqual(['tools']);
        expect(
            capabilitiesForCall({ messages: [...ASK, { role: 'assistant', content: '', toolCalls: [CALL] }] }),
        ).toEqual(['tools']);
    });

    it('parses arguments from an object or a JSON string, and nothing else', () => {
        expect(parseToolArguments({ a: 1 })).toEqual({ a: 1 });
        expect(parseToolArguments('{"a":1}')).toEqual({ a: 1 });
        expect(parseToolArguments('')).toEqual({});
        expect(parseToolArguments('{"a":')).toBeUndefined();
        expect(parseToolArguments('[1]')).toBeUndefined();
        expect(parseToolArguments(null)).toBeUndefined();
    });

    it('builds the assistant turn with its calls and replay copy', () => {
        const replay = { wire: 'anthropic', content: [{ type: 'thinking', signature: 's' }] };
        expect(
            assistantTurn({ text: '', toolCalls: [CALL], replay, tokens: null, model: 'm', provider: 'p', raw: null }),
        ).toEqual({ role: 'assistant', content: '', toolCalls: [CALL], replay });
    });
});

// ---------------------------------------------------------------------------
// Through the real resolver + instrumented client
// ---------------------------------------------------------------------------

const CONTEXT: AiTenancyTuple = { userId: 'user-1', organizationId: 'org-a', appId: 'app-1', impersonated: false };
const PLATFORM: PlatformAiConfig = {
    accountId: 'acct',
    gateway: 'gw',
    provider: 'openai',
    providerKey: 'platform-key-0123456789',
    model: 'gpt-4o-mini',
};

interface Harness {
    ai: AiProvisioning<AiTenancyTuple>;
    store: MemoryStore;
    transport: MockTransport;
    events: Array<{ event: string; payload: Record<string, unknown> }>;
}

function harness(): Harness {
    const store = createMemoryStore();
    const transport = createMockTransport();
    const events: Harness['events'] = [];
    const ai = createAiProvisioning<AiTenancyTuple>({
        keyring: createTestKeyring(),
        store,
        transport,
        platform: PLATFORM,
        registry: createProviderRegistry(),
        tasks: [{ key: 'chat' }, { key: 'agent', requiredCapabilities: ['tools'] }],
        contextFrom: (tuple: AiTenancyTuple) => tuple,
        verifyMembership: () => true,
        authorize: () => true,
        quota: () => true,
        eventSink: (event: string, payload: unknown) =>
            events.push({ event, payload: payload as Record<string, unknown> }),
    } as never) as AiProvisioning<AiTenancyTuple>;
    return { ai, store, transport, events };
}

async function clientFor(h: Harness, task: string) {
    return (await h.ai.resolve(h.ai.contextFrom(CONTEXT), task)).client!;
}

async function encryptedCredential(overrides: Partial<CredentialRecord>): Promise<CredentialRecord> {
    const base = credentialFixture(overrides);
    const { envelope, keyId, formatVersion } = await encryptSecret({
        plaintext: 'sk-tenant-abcdefgh',
        keyring: createTestKeyring(),
        aad: {
            credentialId: base.id,
            organizationId: base.organizationId,
            userId: base.userId,
            appId: base.appId,
            provider: base.provider,
        },
    });
    return { ...base, secret: { kind: 'inline', ciphertext: envelope }, keyId, formatVersion };
}

describe('a tool call may only run on a task that declared `tools`', () => {
    it('refuses tools on a task without the declaration, before any request', async () => {
        const h = harness();
        const result = await (await clientFor(h, 'chat')).complete({ messages: ASK, tools: [TOOL] });
        expect(result).toMatchObject({ ok: false, code: 'CONFIGURATION' });
        expect(result.ok ? '' : result.message).toMatch(/requiredCapabilities: \['tools'\]/);
        expect(h.transport.calls).toHaveLength(0);
    });

    it('passes tools through and returns the parsed calls when the task declares them', async () => {
        const h = harness();
        h.transport.script({ toolCalls: [CALL] });
        const result = await (await clientFor(h, 'agent')).complete({ messages: ASK, tools: [TOOL] });
        expect(result).toMatchObject({ ok: true, result: { toolCalls: [CALL], finishReason: 'tool_calls' } });
        expect(h.transport.calls[0]!.options).toMatchObject({ tools: [TOOL] });
    });

    it('refuses a streamed tool call as UNSUPPORTED_OPERATION', async () => {
        const h = harness();
        const events = [];
        for await (const event of (await clientFor(h, 'agent')).stream({ messages: ASK, tools: [TOOL] })) {
            events.push(event);
        }
        expect(events).toEqual([
            expect.objectContaining({
                type: 'error',
                error: expect.objectContaining({ code: 'UNSUPPORTED_OPERATION' }),
            }),
        ]);
        expect(h.transport.calls).toHaveLength(0);
    });

    it('selects only credentials whose model the registry says can call tools', async () => {
        const h = harness();
        // Groq's registry defaults include `tools`; DeepSeek's do not (its tool route is refused).
        h.store.seed([await encryptedCredential({ provider: 'groq', model: 'llama-3.3-70b-versatile' })]);
        expect((await h.ai.resolve(h.ai.contextFrom(CONTEXT), 'agent')).source).toBe('byok');

        h.store.seed([await encryptedCredential({ provider: 'deepseek', model: 'deepseek-chat' })]);
        expect((await h.ai.resolve(h.ai.contextFrom(CONTEXT), 'agent')).source).toBe('platform');
    });

    it('resolves CAPABILITY_UNMET where the route cannot carry tools', async () => {
        const h = harness();
        h.transport.script({ unsupported: ['tools'] });
        expect(await h.ai.resolve(h.ai.contextFrom(CONTEXT), 'agent')).toMatchObject({
            client: null,
            reason: 'CAPABILITY_UNMET',
        });
        expect((await h.ai.resolve(h.ai.contextFrom(CONTEXT), 'chat')).client).not.toBeNull();
    });
});

describe('the tool-call guarantee', () => {
    it('turns malformed arguments into INVALID_RESPONSE: metered, key healthy', async () => {
        const recordOutcome = vi.fn().mockResolvedValue(undefined);
        const events: Array<{ event: string; payload: Record<string, unknown> }> = [];
        const client = createInstrumentedClient({
            raw: {
                complete: async () => ({
                    ok: true,
                    result: {
                        text: '',
                        invalidToolCalls: [{ id: 'call_x', name: 'get_weather' }],
                        tokens: { input: 50, output: 7 },
                        model: 'gpt-4o-mini',
                        provider: 'openai',
                        raw: null,
                    },
                }),
                async *stream() {},
            },
            platformFallback: null,
            config: {
                provider: 'openai',
                model: 'openai/gpt-4o-mini',
                secret: null,
                alias: null,
                transportConfig: {},
                provenance: {
                    source: 'byok',
                    credentialId: 'cred-1',
                    taskKey: 'agent',
                    appId: null,
                    organizationId: null,
                    userId: 'user-1',
                },
            },
            source: 'byok',
            taskKey: 'agent',
            taskCapabilities: ['tools'],
            degradation: 'strict',
            emit: (event, payload) => events.push({ event, payload: payload as unknown as Record<string, unknown> }),
            defer: () => {},
            recordOutcome,
            redactionSentinels: [],
        });

        const result = await client.complete({ messages: ASK, tools: [TOOL] });
        expect(result).toMatchObject({ ok: false, code: 'INVALID_RESPONSE' });
        expect(result.ok ? '' : result.message).toMatch(/"get_weather"/);
        expect(recordOutcome).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
        expect(events.find((e) => e.event === 'call.completed')!.payload).toMatchObject({
            outcome: 'error',
            errorCode: 'INVALID_RESPONSE',
            inputTokens: 50,
            outputTokens: 7,
        });
    });
});

describe('runWithTools', () => {
    it('runs the tool, feeds the result back, and stops on a plain answer', async () => {
        const h = harness();
        h.transport.script({ replies: [{ toolCalls: [CALL] }, { text: 'It is 18C in Paris.' }] });
        const client = await clientFor(h, 'agent');
        const execute = vi.fn().mockResolvedValue({ content: '18C' });

        const run = await runWithTools({ complete: (o) => client.complete(o), messages: ASK, tools: [TOOL], execute });

        expect(run).toMatchObject({ ok: true, result: { text: 'It is 18C in Paris.', finishReason: 'stop' } });
        expect(execute).toHaveBeenCalledWith(CALL, { signal: undefined });
        expect(run.steps).toEqual([[CALL]]);
        expect(run.messages).toEqual([
            ...ASK,
            { role: 'assistant', content: '', toolCalls: [CALL] },
            { role: 'tool', toolCallId: 'call_1', name: 'get_weather', content: '18C' },
            { role: 'assistant', content: 'It is 18C in Paris.' },
        ]);
        // Every step resends the tools; the second carries the whole transcript so far.
        expect(h.transport.calls).toHaveLength(2);
        expect((h.transport.calls[1]!.options as { messages: AiMessage[] }).messages).toHaveLength(3);
        expect(h.transport.calls.every((c) => (c.options as { tools?: unknown }).tools)).toBe(true);
    });

    it('turns a throwing tool and an unknown tool into error results, not a crash', async () => {
        const h = harness();
        const unknown = { id: 'call_2', name: 'launch_rockets', arguments: {} };
        h.transport.script({ replies: [{ toolCalls: [CALL, unknown] }, { text: 'done' }] });
        const client = await clientFor(h, 'agent');

        const run = await runWithTools({
            complete: (o) => client.complete(o),
            messages: ASK,
            tools: [TOOL],
            execute: async () => {
                throw new Error('weather service down');
            },
        });

        expect(run.ok).toBe(true);
        expect(run.messages.filter((m) => m.role === 'tool')).toEqual([
            {
                role: 'tool',
                toolCallId: 'call_1',
                name: 'get_weather',
                content: 'Tool "get_weather" failed: weather service down',
                isError: true,
            },
            {
                role: 'tool',
                toolCallId: 'call_2',
                name: 'launch_rockets',
                content: 'Unknown tool "launch_rockets".',
                isError: true,
            },
        ]);
    });

    it('stops after maxSteps model calls, forbidding tools on the last so it is spent answering', async () => {
        const h = harness();
        h.transport.script({ toolCalls: [CALL] });
        const client = await clientFor(h, 'agent');
        const execute = vi.fn().mockResolvedValue({ content: '18C' });

        const run = await runWithTools({
            complete: (o) => client.complete(o),
            messages: ASK,
            tools: [TOOL],
            execute,
            maxSteps: 2,
        });

        expect(h.transport.calls).toHaveLength(2);
        expect(execute).toHaveBeenCalledTimes(1);
        // The last allowed call goes out with toolChoice 'none'. The scripted model ignores it
        // and calls tools anyway: those calls are left unexecuted, exactly as before.
        expect(h.transport.calls.map((c) => (c.options as { toolChoice?: unknown }).toolChoice)).toEqual([
            undefined,
            'none',
        ]);
        expect(run).toMatchObject({ ok: true, result: { finishReason: 'tool_calls' } });
    });

    it.each([
        [999, 20],
        // NaN compares false to everything: it must fall back to the default, never uncap the loop.
        [Number.NaN, 6],
        [Number.POSITIVE_INFINITY, 6],
        [0, 1],
    ])('maxSteps %s → %s model calls', async (maxSteps, calls) => {
        const complete = vi.fn(
            async (): Promise<AiCompleteResult> => ({
                ok: true,
                result: { text: '', toolCalls: [CALL], tokens: null, model: 'm', provider: 'p', raw: null },
            }),
        );
        await runWithTools({
            complete,
            messages: ASK,
            tools: [TOOL],
            execute: async () => ({ content: 'x' }),
            maxSteps,
        });
        expect(complete).toHaveBeenCalledTimes(calls);
    });

    it('runs at most maxCallsPerStep calls of one reply, and answers the rest so the turn stays valid', async () => {
        const calls = Array.from({ length: 5 }, (_, i) => ({ ...CALL, id: `call_${i}` }));
        const replies: AiCompleteResult[] = [
            { ok: true, result: { text: '', toolCalls: calls, tokens: null, model: 'm', provider: 'p', raw: null } },
            { ok: true, result: { text: 'done', tokens: null, model: 'm', provider: 'p', raw: null } },
        ];
        const execute = vi.fn().mockResolvedValue({ content: '18C' });
        const run = await runWithTools({
            complete: async () => replies.shift()!,
            messages: ASK,
            tools: [TOOL],
            execute,
            maxCallsPerStep: 2,
        });
        expect(execute).toHaveBeenCalledTimes(2);
        const results = run.messages.filter((m) => m.role === 'tool');
        expect(results.map((m) => m.toolCallId)).toEqual(calls.map((c) => c.id));
        expect(results.slice(2).every((m) => m.isError && String(m.content).startsWith('Not run'))).toBe(true);
    });

    it('cuts a long tool result, and stops running tools once the run’s output budget is spent', async () => {
        const reply = (id: string): AiCompleteResult => ({
            ok: true,
            result: { text: '', toolCalls: [{ ...CALL, id }], tokens: null, model: 'm', provider: 'p', raw: null },
        });
        const replies: AiCompleteResult[] = [
            reply('a'),
            reply('b'),
            reply('c'),
            { ok: true, result: { text: 'done', tokens: null, model: 'm', provider: 'p', raw: null } },
        ];
        const execute = vi.fn().mockResolvedValue({ content: 'x'.repeat(1_000) });
        const seenChoices: unknown[] = [];
        const run = await runWithTools({
            complete: async (options) => {
                seenChoices.push(options.toolChoice);
                return replies.shift()!;
            },
            messages: ASK,
            tools: [TOOL],
            execute,
            maxResultCharacters: 600,
            maxRunCharacters: 900,
        });
        const [first, second, third] = run.messages.filter((m) => m.role === 'tool').map((m) => String(m.content));
        expect(first).toMatch(/^x{600}\n\[cut: 400 more characters\./);
        expect(second).toMatch(/^x{300}\n\[cut: 700 more characters\./);
        expect(third).toMatch(/^Not run: this question has used up its tool output/);
        expect(execute).toHaveBeenCalledTimes(2);
        // Once the budget is spent, every later call forbids tools: running one would only waste it.
        expect(seenChoices).toEqual([undefined, undefined, 'none', 'none']);
    });

    it('adds up the tokens of every step', async () => {
        const h = harness();
        h.transport.script({ replies: [{ toolCalls: [CALL] }, { text: 'done' }] });
        const client = await clientFor(h, 'agent');
        const run = await runWithTools({
            complete: (o) => client.complete(o),
            messages: ASK,
            tools: [TOOL],
            execute: async () => ({ content: '18C' }),
        });
        if (!run.ok) throw new Error(run.message);
        const last = run.result.tokens!;
        expect(run.usage).toMatchObject({ input: last.input * 2, output: last.output * 2 });
    });

    it('sends a forced toolChoice on the first call only', async () => {
        const h = harness();
        h.transport.script({ replies: [{ toolCalls: [CALL] }, { text: 'done' }] });
        const client = await clientFor(h, 'agent');
        await runWithTools({
            complete: (o) => client.complete(o),
            messages: ASK,
            tools: [TOOL],
            toolChoice: 'required',
            execute: async () => ({ content: '18C' }),
        });
        expect(h.transport.calls.map((c) => (c.options as { toolChoice?: unknown }).toolChoice)).toEqual([
            'required',
            undefined,
        ]);
    });

    it('returns a failed step as the result, with the transcript so far', async () => {
        const h = harness();
        h.transport.script({ replies: [{ toolCalls: [CALL] }, { status: 429 }] });
        const client = await clientFor(h, 'agent');
        const run = await runWithTools({
            complete: (o) => client.complete(o),
            messages: ASK,
            tools: [TOOL],
            execute: async () => ({ content: '18C' }),
        });
        expect(run).toMatchObject({ ok: false, code: 'RATE_LIMITED', steps: [[CALL]] });
        expect(run.messages).toHaveLength(3);
    });

    it('stops before calling the model when the signal is already aborted', async () => {
        const complete = vi.fn();
        const controller = new AbortController();
        controller.abort();
        const run = await runWithTools({
            complete,
            messages: ASK,
            tools: [TOOL],
            execute: async () => ({ content: 'x' }),
            signal: controller.signal,
        });
        expect(run).toMatchObject({ ok: false, code: 'TIMEOUT' });
        expect(complete).not.toHaveBeenCalled();
    });
});
