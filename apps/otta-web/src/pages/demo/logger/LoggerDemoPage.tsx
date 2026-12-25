import {
    ConsoleTransport,
    createLogger,
    jsonFormatter,
    LogLevelEnum,
    MemoryTransport,
    simpleFormatter,
    type LogEntry,
} from '@ottabase/logger';
import { Button, cn, RollingNumber, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { Eraser, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

const LEVELS = [
    { name: 'debug', label: 'Debug', value: LogLevelEnum.DEBUG, ink: 'text-muted-foreground' },
    { name: 'info', label: 'Info', value: LogLevelEnum.INFO, ink: 'text-foreground' },
    { name: 'warn', label: 'Warn', value: LogLevelEnum.WARN, ink: 'text-warning-text' },
    { name: 'error', label: 'Error', value: LogLevelEnum.ERROR, ink: 'text-destructive-text' },
] as const;
type LevelName = (typeof LEVELS)[number]['name'];

/** A quiet morning in a small shop: what it writes, in order, round and round. */
const STORY: { level: LevelName; message: string; context: Record<string, unknown> }[] = [
    { level: 'info', message: 'request started', context: { method: 'GET', path: '/orders' } },
    { level: 'debug', message: 'cache hit', context: { key: 'orders:open', ageMs: 412 } },
    { level: 'info', message: 'request finished', context: { status: 200, ms: 18 } },
    { level: 'debug', message: 'session refreshed', context: { userId: 'u_81' } },
    { level: 'warn', message: 'payment provider is slow', context: { ms: 2140, limitMs: 1500 } },
    { level: 'info', message: 'order placed', context: { orderId: 'o_1093', total: 48.5 } },
    { level: 'debug', message: 'mail queued', context: { template: 'receipt' } },
    { level: 'error', message: 'mail was refused', context: { code: 550, attempt: 1 } },
    { level: 'debug', message: 'retry scheduled', context: { inMs: 30000 } },
    { level: 'info', message: 'mail sent', context: { template: 'receipt', attempt: 2 } },
];

const KEPT = 60;

export function LoggerDemoPage() {
    const [level, setLevel] = useState<LevelName>('info');
    const [json, setJson] = useState(false);
    const [child, setChild] = useState(true);
    const [toConsole, setToConsole] = useState(false);
    // Reduced motion starts still: a terminal that moves by itself is motion too
    const [running, setRunning] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const [lines, setLines] = useState<LogEntry[]>([]);
    const [written, setWritten] = useState(0);
    const [kept, setKept] = useState(0);
    const [memory] = useState(() => new MemoryTransport({ maxSize: KEPT }));
    const step = useRef(0);
    const screen = useRef<HTMLDivElement>(null);
    const format = json ? jsonFormatter : simpleFormatter;

    const logger = useMemo(() => {
        const base = createLogger({
            level: LEVELS.find((entry) => entry.name === level)!.value,
            transports: [memory, ...(toConsole ? [new ConsoleTransport({ formatter: format })] : [])],
        });
        return child ? base.child({ requestId: 'req_7f2' }) : base;
    }, [level, child, toConsole, format, memory]);

    const write = (name: LevelName, message: string, context: Record<string, unknown>) => {
        const before = memory.getLogs().at(-1);
        if (name === 'error') logger.error(message, undefined, context);
        else logger[name](message, context);
        const logs = memory.getLogs();
        setLines(logs);
        setWritten((count) => count + 1);
        // The logger decides, not this page: a line below the level never reaches the transport
        if (logs.at(-1) !== before) setKept((count) => count + 1);
    };
    const writeNext = useRef(() => {});
    writeNext.current = () => {
        const { level: name, message, context } = STORY[step.current++ % STORY.length];
        write(name, message, context);
    };

    useEffect(() => {
        if (!running) return;
        const timer = window.setInterval(() => !document.hidden && writeNext.current(), 900);
        return () => window.clearInterval(timer);
    }, [running]);

    // Follow the newest line, unless the reader has scrolled up to look at an older one
    useEffect(() => {
        const box = screen.current;
        if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 80) box.scrollTop = box.scrollHeight;
    }, [lines]);

    const clear = () => {
        memory.clear();
        setLines([]);
        setWritten(0);
        setKept(0);
    };

    const code = `import { ${['ConsoleTransport', 'createLogger', json ? 'jsonFormatter' : 'simpleFormatter', 'LogLevelEnum'].join(', ')} } from '@ottabase/logger';

const logger = createLogger({
    level: LogLevelEnum.${level.toUpperCase()},
    transports: [new ConsoleTransport({ formatter: ${json ? 'jsonFormatter' : 'simpleFormatter'} })],
});
${
    child
        ? `
const request = logger.child({ requestId: 'req_7f2' });
request.info('order placed', { orderId: 'o_1093' });`
        : `
logger.info('order placed', { orderId: 'o_1093' });`
}`;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="One logger for the browser and the Worker, as loud as you like." />

            <Stage
                title="Raise the level, and the small talk stops"
                bleed
                code={code}
                controls={
                    <>
                        <StageControl label="Level">
                            <ToggleGroup
                                type="single"
                                aria-label="Level"
                                value={level}
                                onValueChange={(value) => value && setLevel(value as LevelName)}
                            >
                                {LEVELS.map((entry) => (
                                    <ToggleGroupItem key={entry.name} value={entry.name}>
                                        {entry.label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="As JSON" htmlFor="logger-json">
                            <Switch id="logger-json" checked={json} onCheckedChange={setJson} />
                        </StageControl>
                        <StageControl label="With the request's ID" htmlFor="logger-child">
                            <Switch id="logger-child" checked={child} onCheckedChange={setChild} />
                        </StageControl>
                        <StageControl label="To the browser's console too" htmlFor="logger-console">
                            <Switch id="logger-console" checked={toConsole} onCheckedChange={setToConsole} />
                        </StageControl>
                    </>
                }
            >
                <div data-brand-scope="terminal" className="flex flex-col bg-background text-foreground">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5 sm:px-5">
                        <span className="text-sm tabular-nums text-muted-foreground">
                            <span className="font-medium text-foreground">
                                <RollingNumber value={kept} />
                            </span>{' '}
                            of <RollingNumber value={written} /> lines kept
                        </span>
                        <span className="ml-auto flex items-center gap-1">
                            <Button variant="ghost" size="sm" onClick={() => setRunning((value) => !value)}>
                                {running ? <Pause className="draw-line" /> : <Play className="draw-line" />}
                                {running ? 'Pause' : 'Run'}
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Clear the screen"
                                title="Clear"
                                disabled={written === 0}
                                onClick={clear}
                            >
                                <Eraser className="draw-line" />
                            </Button>
                        </span>
                    </div>
                    {/* A log, but not a live region: it speaks once a second */}
                    <div
                        ref={screen}
                        role="log"
                        aria-live="off"
                        aria-label="Log lines"
                        tabIndex={0}
                        className="h-80 overflow-auto px-4 py-3 font-mono text-[0.8125rem] leading-relaxed sm:px-5"
                    >
                        {lines.length === 0 ? (
                            <span className="text-muted-foreground">
                                {written > 0 ? 'Nothing this serious yet.' : 'Waiting for the first line.'}
                            </span>
                        ) : (
                            lines.map((entry, index) => (
                                <div
                                    key={`${entry.timestamp}-${index}`}
                                    className={cn(
                                        'whitespace-pre-wrap break-words',
                                        LEVELS.find((known) => known.value === entry.level)?.ink,
                                    )}
                                >
                                    {format(entry)}
                                </div>
                            ))
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
                        <span className="mr-1 text-sm text-muted-foreground">Write one yourself</span>
                        {LEVELS.map((entry) => (
                            <Button
                                key={entry.name}
                                variant="outline"
                                size="sm"
                                className="font-mono"
                                onClick={() => write(entry.name, 'written by you', { from: 'the demo' })}
                            >
                                {entry.name}
                            </Button>
                        ))}
                    </div>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Send lines where you need them',
                        text: 'To the console, a file, an HTTP endpoint, Sentry, or memory for a test. Several at once, each with its own level.',
                    },
                    {
                        title: 'A child remembers',
                        text: "Give a request its own logger, and its ID is on every line it writes. Finding one person's trouble becomes a search.",
                    },
                    {
                        title: 'Errors keep their stack',
                        text: 'Pass the error itself as the second argument. The JSON shape carries its name, message and stack.',
                    },
                ]}
            />
        </div>
    );
}
