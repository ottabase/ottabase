import { api } from '@/lib/api';
import {
    Button,
    ConfirmDialog,
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Input,
    NumberInput,
    Progress,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { CallLog, literal, ModeTag, useCalls, useOwnerMode, Wire } from './service';

const ENDPOINT = '/api/cloudflare/kv';
/** KV keeps nothing for less than a minute. */
const SHORTEST = 60;

const KEEPS = { ever: null, minute: 60, hour: 3600 } as const;

/** What the last read brought back. */
type Read = { state: 'none' } | { state: 'found'; key: string; value: string } | { state: 'missing'; key: string };

export function CloudflareKVDemoPage() {
    const mode = useOwnerMode();
    const { calls, busy, call } = useCalls(mode);
    const [key, setKey] = useState('demo:door-sign');
    const [value, setValue] = useState('Open until six');
    const [ttl, setTtl] = useState<number | null>(null);
    const [read, setRead] = useState<Read>({ state: 'none' });
    const [expiry, setExpiry] = useState<{ key: string; at: number; ttl: number } | null>(null);
    const [now, setNow] = useState(Date.now());
    const sample = useRef(new Map<string, { value: string; until: number }>());

    const name = key.trim();
    const keeps = (Object.keys(KEEPS) as (keyof typeof KEEPS)[]).find((option) => KEEPS[option] === ttl) ?? 'own';
    const left = expiry && expiry.key === name ? Math.max(0, Math.ceil((expiry.at - now) / 1000)) : null;

    useEffect(() => {
        if (!expiry) return;
        const timer = setInterval(() => {
            setNow(Date.now());
            if (Date.now() > expiry.at) clearInterval(timer);
        }, 1000);
        return () => clearInterval(timer);
    }, [expiry]);

    const write = async () => {
        const done = await call(
            { verb: 'Write', on: name, note: () => (ttl ? `kept for ${ttl.toLocaleString('en-US')} seconds` : 'kept') },
            () => api(ENDPOINT, { method: 'POST', body: { key: name, value, ttl: ttl ?? undefined } }),
            () => {
                sample.current.set(name, { value, until: ttl ? Date.now() + ttl * 1000 : Infinity });
                return {};
            },
        );
        if (!done) return;
        setNow(Date.now());
        setExpiry(ttl ? { key: name, at: Date.now() + ttl * 1000, ttl } : null);
    };

    const readBack = async () => {
        const answer = await call<{ value?: string | null }>(
            { verb: 'Read', on: name, note: (found) => (found.value == null ? 'nothing there' : 'found') },
            () => api(ENDPOINT, { params: { key: name } }),
            () => {
                const kept = sample.current.get(name);
                return { value: kept && kept.until > Date.now() ? kept.value : null };
            },
        );
        if (!answer) return;
        setRead(
            answer.value == null ? { state: 'missing', key: name } : { state: 'found', key: name, value: answer.value },
        );
    };

    const remove = async () => {
        const done = await call(
            { verb: 'Delete', on: name, note: () => 'gone' },
            () => api(ENDPOINT, { method: 'DELETE', params: { key: name } }),
            () => {
                sample.current.delete(name);
                return {};
            },
        );
        if (!done) return;
        setExpiry(null);
        setRead({ state: 'missing', key: name });
    };

    const ready = mode !== 'checking' && !busy && name !== '';
    const quoted = literal(name);
    const code = [
        "import { createKVClient } from '@ottabase/cf/kv';",
        '',
        'const kv = createKVClient({ namespace: env.OBCF_KV });',
        '',
        `await kv.put(${quoted}, ${literal(value)}${ttl ? `, { expirationTtl: ${ttl} }` : ''});`,
        `const { data } = await kv.getText(${quoted}); // null when there is nothing`,
        `await kv.delete(${quoted});`,
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="A value under a name, read fast from anywhere. For settings, flags and answers worth keeping for a while."
                actions={<ModeTag mode={mode} />}
            />

            <Stage
                title="Write it, then read it back"
                description={
                    mode === 'sample'
                        ? 'This one keeps the value in the page. The live one writes to the app’s own store, so it is for the app’s owner.'
                        : 'This is the app’s own store, so any key you read, change or delete here is a real one.'
                }
                code={code}
                language="ts"
                bleed
            >
                <Wire icon={KeyRound} name="KV" busy={busy !== null} className="px-4 pb-8 pt-10" />
                <div className="grid gap-x-10 gap-y-8 px-4 pb-10 sm:px-10 lg:grid-cols-2">
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            void write();
                        }}
                    >
                        <FieldGroup className="gap-5">
                            <Field>
                                <FieldLabel htmlFor="kv-key">Key</FieldLabel>
                                <Input
                                    id="kv-key"
                                    value={key}
                                    onChange={(event) => setKey(event.target.value)}
                                    className="font-mono text-[0.8125rem]"
                                    spellCheck={false}
                                    autoComplete="off"
                                />
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="kv-value">Value</FieldLabel>
                                <Textarea
                                    id="kv-value"
                                    rows={2}
                                    value={value}
                                    onChange={(event) => setValue(event.target.value)}
                                />
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="kv-ttl">Keep it</FieldLabel>
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <ToggleGroup
                                        type="single"
                                        value={keeps}
                                        onValueChange={(next) => next && setTtl(KEEPS[next as keyof typeof KEEPS])}
                                        aria-label="Keep it"
                                    >
                                        <ToggleGroupItem value="ever">For good</ToggleGroupItem>
                                        <ToggleGroupItem value="minute">A minute</ToggleGroupItem>
                                        <ToggleGroupItem value="hour">An hour</ToggleGroupItem>
                                    </ToggleGroup>
                                    <NumberInput
                                        id="kv-ttl"
                                        aria-label="Seconds"
                                        value={ttl}
                                        onChange={setTtl}
                                        min={SHORTEST}
                                        decimalScale={0}
                                        suffix="s"
                                        placeholder="seconds"
                                        className="w-32"
                                    />
                                </div>
                                <FieldDescription>A minute is the shortest KV can do.</FieldDescription>
                            </Field>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button type="submit" disabled={!ready || !value} loading={busy === 'Write'}>
                                    Write it
                                </Button>
                                <Button
                                    variant="outline"
                                    disabled={!ready}
                                    loading={busy === 'Read'}
                                    onClick={() => void readBack()}
                                >
                                    Read it back
                                </Button>
                                <ConfirmDialog
                                    tone="destructive"
                                    trigger={
                                        <Button variant="ghost" disabled={!ready}>
                                            Delete
                                        </Button>
                                    }
                                    title={`Delete ${name}`}
                                    description="The value under this key is gone for everything that reads it. This cannot be undone."
                                    primaryActionText="Delete the key"
                                    onConfirm={() => void remove()}
                                />
                            </div>
                        </FieldGroup>
                    </form>

                    <div className="flex flex-col items-center justify-center gap-6">
                        <DoorSign read={read} />
                        {/* The room for the countdown is always there, so nothing jumps */}
                        <div className="flex h-9 w-full max-w-72 flex-col justify-end gap-2">
                            {left !== null && expiry && (
                                <>
                                    <p className="text-center text-[0.8125rem] tabular-nums text-muted-foreground">
                                        {left > 0
                                            ? `Gone by itself in ${left.toLocaleString('en-US')} s`
                                            : 'Expired. Read it again to see.'}
                                    </p>
                                    <Progress
                                        value={(left / expiry.ttl) * 100}
                                        aria-label="Time left before it expires"
                                        className="h-1"
                                    />
                                </>
                            )}
                        </div>
                    </div>
                </div>
                <CallLog calls={calls} mode={mode} />
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Fast to read, slow to travel',
                        text: 'A new value is there at once where you wrote it. Elsewhere in the world it can take a minute or more.',
                    },
                    {
                        title: 'It forgets on time',
                        text: 'Give a value a life and KV removes it for you. Nothing has to clean up after it.',
                    },
                    {
                        title: 'Not for counting',
                        text: 'Two writes at the same moment do not add up, the last one wins. Count in D1 or a Durable Object.',
                    },
                ]}
            />
        </div>
    );
}

/** The value as the shop would use it: a sign that hangs in the door and says what the last read said. */
function DoorSign({ read }: { read: Read }) {
    return (
        <figure className="flex w-full max-w-72 flex-col items-center gap-3" aria-live="polite">
            <svg viewBox="0 0 120 28" className="-mb-3 h-7 w-30 text-input" aria-hidden="true" fill="none">
                <path d="M12 28 60 3l48 25" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="60" cy="3" r="3" fill="currentColor" />
            </svg>
            <div className="grid min-h-28 w-full place-items-center rounded-xl border bg-card px-5 py-6 text-center shadow-sm">
                {read.state === 'found' ? (
                    <p
                        key={read.value}
                        className="max-h-32 w-full animate-in overflow-y-auto text-balance break-words font-heading text-2xl font-semibold leading-tight tracking-[-0.03em] duration-normal ease-theme fade-in zoom-in-95"
                    >
                        {read.value}
                    </p>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        {read.state === 'missing' ? 'Nothing is kept under this key' : 'Nothing read yet'}
                    </p>
                )}
            </div>
            <figcaption className="h-5 max-w-full truncate font-mono text-[0.8125rem] text-muted-foreground">
                {read.state === 'none' ? '' : read.key}
            </figcaption>
        </figure>
    );
}
