import { api, isApiError } from '@/lib/api';
import { Button, cn, Field, FieldDescription, FieldLabel, Input, Stat, StatGroup } from '@ottabase/ui';
import { Gauge } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { CallLog, literal, ModeTag, useCalls, useOwnerMode, Wire } from './service';

/** What `wrangler.jsonc` gives OBCF_RATE_LIMITER: this many calls for each key, in this many seconds. */
const LIMIT = 10;
const PERIOD = 60;
const BURST = 12;
const SHOWN = 36;

interface Verdict {
    id: number;
    key: string;
    ok: boolean;
    at: number;
}

export function CloudflareRateLimitingDemoPage() {
    const mode = useOwnerMode();
    const { calls, busy, call } = useCalls(mode);
    const [key, setKey] = useState('demo:front-door');
    const [verdicts, setVerdicts] = useState<Verdict[]>([]);
    const [running, setRunning] = useState(false);
    const [now, setNow] = useState(Date.now());
    const next = useRef(1);
    const stopped = useRef(false);
    const sample = useRef(new Map<string, number[]>());

    const name = key.trim();
    const mine = verdicts.filter((verdict) => verdict.key === name).slice(-SHOWN);
    const inWindow = mine.filter((verdict) => now - verdict.at < PERIOD * 1000);

    // Marks fade as they fall out of the last minute
    useEffect(() => {
        if (verdicts.length === 0) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [verdicts.length]);
    useEffect(() => {
        stopped.current = false;
        return () => {
            stopped.current = true;
        };
    }, []);

    const knock = async () => {
        const answer = await call<{ ok: boolean }>(
            { verb: 'Knock', on: name, note: (said) => (said.ok ? 'let in' : 'refused, 429') },
            async () => {
                try {
                    await api('/api/cloudflare/rate-limiting', { method: 'POST', body: { key: name } });
                    return { ok: true };
                } catch (error) {
                    // Being refused is an answer here, not a fault
                    if (isApiError(error) && error.status === 429) return { ok: false };
                    throw error;
                }
            },
            () => {
                const recent = (sample.current.get(name) ?? []).filter((at) => Date.now() - at < PERIOD * 1000);
                const ok = recent.length < LIMIT;
                sample.current.set(name, ok ? [...recent, Date.now()] : recent);
                return { ok };
            },
        );
        if (!answer) return false;
        setNow(Date.now());
        setVerdicts((all) => [...all, { id: next.current++, key: name, ok: answer.ok, at: Date.now() }]);
        return true;
    };

    const burst = async () => {
        setRunning(true);
        for (let count = 0; count < BURST && !stopped.current; count++) {
            if (!(await knock())) break;
        }
        if (!stopped.current) setRunning(false);
    };

    const ready = mode !== 'checking' && busy === null && !running && name !== '';
    const letIn = mine.filter((verdict) => verdict.ok).length;
    const code = [
        "import { createRateLimitingClient } from '@ottabase/cf/rate-limiting';",
        '',
        'const limiter = createRateLimitingClient({ rateLimiter: env.OBCF_RATE_LIMITER });',
        `const answer = await limiter.limit({ key: ${literal(name)} });`,
        '',
        'if (answer.success && !answer.data.success) {',
        "    return errorResponse('Too many requests', 429);",
        '}',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="A doorkeeper for anything that can be asked too often: a sign-in, a form, a costly call."
                actions={<ModeTag mode={mode} />}
            />

            <Stage
                title="Knock until it says no"
                description={
                    mode === 'sample'
                        ? `This one counts in the page, by the same rule: ${LIMIT} in ${PERIOD} seconds for each key. The live one is for the app’s owner.`
                        : `${LIMIT} knocks in ${PERIOD} seconds for each key, then the door stays shut for a while.`
                }
                code={code}
                language="ts"
                bleed
            >
                <Wire icon={Gauge} name="Limiter" busy={busy !== null} className="px-4 pb-6 pt-10" />

                <div className="flex flex-col gap-8 px-4 pb-10 sm:px-10">
                    <Marks verdicts={mine} now={now} />

                    <div className="grid items-end gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                        <form
                            className="flex flex-col gap-4"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (ready) void knock();
                            }}
                        >
                            <Field>
                                <FieldLabel htmlFor="rate-key">Who is knocking</FieldLabel>
                                <Input
                                    id="rate-key"
                                    value={key}
                                    onChange={(event) => setKey(event.target.value)}
                                    disabled={running}
                                    className="font-mono text-[0.8125rem]"
                                    spellCheck={false}
                                    autoComplete="off"
                                />
                                <FieldDescription>
                                    A user, an address, a form. Change it and the count starts again.
                                </FieldDescription>
                            </Field>
                            <div className="flex flex-wrap gap-2">
                                <Button type="submit" disabled={!ready}>
                                    Knock
                                </Button>
                                <Button
                                    variant="outline"
                                    disabled={!ready}
                                    loading={running}
                                    onClick={() => void burst()}
                                >
                                    Knock {BURST} times
                                </Button>
                            </div>
                        </form>
                        <StatGroup className="grid-cols-3">
                            <Stat label="Counted" value={inWindow.length} />
                            <Stat label="Let in" value={letIn} />
                            <Stat label="Refused" value={mine.length - letIn} />
                        </StatGroup>
                    </div>
                </div>
                <CallLog calls={calls} mode={mode} />
            </Stage>

            <Facts
                items={[
                    {
                        title: 'The key is yours to choose',
                        text: 'Limit by person, by address or by the thing they ask for. Each key has a count of its own.',
                    },
                    {
                        title: 'Fast, not exact',
                        text: 'Each Cloudflare location keeps its own count, so a crowd spread over the world gets through a little more.',
                    },
                    {
                        title: 'Not every door is the same',
                        text: 'Uploads, API keys and the assistant have limiters of their own, so a busy one cannot shut the others.',
                    },
                ]}
            />
        </div>
    );
}

/** Every knock as a bar: tall when the door opened, short when it did not. What is older than the window is faint. */
function Marks({ verdicts, now }: { verdicts: Verdict[]; now: number }) {
    const empty = Math.max(0, SHOWN - verdicts.length);
    return (
        <div
            role="img"
            aria-label={`${verdicts.filter((one) => one.ok).length} let in, ${verdicts.filter((one) => !one.ok).length} refused`}
            className="flex h-24 items-end gap-1 border-b border-input pb-px sm:gap-1.5"
        >
            {verdicts.map((one) => (
                <span
                    key={one.id}
                    className={cn(
                        'min-w-0 flex-1 origin-bottom animate-in rounded-t-sm transition-opacity duration-slow ease-theme slide-in-from-bottom-6',
                        one.ok ? 'h-full bg-primary' : 'h-1/3 bg-destructive',
                        now - one.at >= PERIOD * 1000 && 'opacity-25',
                    )}
                />
            ))}
            {Array.from({ length: empty }, (_, index) => (
                <span key={`empty-${index}`} className="h-1 min-w-0 flex-1 rounded-t-sm bg-border" />
            ))}
        </div>
    );
}
