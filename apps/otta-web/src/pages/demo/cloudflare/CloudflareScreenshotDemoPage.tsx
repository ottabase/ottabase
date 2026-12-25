import { isApiError } from '@/lib/api';
import { useApiMutation } from '@ottabase/ottaorm/client';
// Types only: the root entry also carries the Worker route.
import type { ScreenshotInput, ScreenshotResponse } from '@ottabase/screenshot';
import {
    Alert,
    AlertDescription,
    Button,
    Field,
    FieldGroup,
    FieldLabel,
    formatFileSize,
    Input,
    NativeSelect,
    NativeSelectOption,
    NumberInput,
    Progress,
    Slider,
    Switch,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { Aperture, Download } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DemoAccountButton, DemoAccountNote, useDemoGate } from '../DemoAccountGate';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { literal } from './service';

type Format = 'png' | 'jpg' | 'webp';

const FORMATS: Record<Format, string> = { webp: 'WebP', jpg: 'JPG', png: 'PNG' };
const SCREENS = {
    laptop: { label: 'Laptop', width: 1280, height: 800 },
    phone: { label: 'Phone', width: 390, height: 844 },
    card: { label: 'Share card', width: 1200, height: 630 },
} as const;
const PLACES = ['/', '/blog', '/docs', '/demo/charts'];

/** What a visitor without an account sees in the frame: this page's own camera, pointed at the front page. */
const SAMPLE = { src: '/ottabase-demo/screenshots/sample-shot.webp', width: 1280, height: 800 };

/** What the last pass over the picture did, in a few words. */
function saved(shot: ScreenshotResponse): string {
    if (shot.optimization === 'applied') {
        const share = Math.round((1 - shot.bytes / shot.originalBytes) * 100);
        return `${share}% smaller than it came out of the browser`;
    }
    if (shot.optimization === 'no-gain') return 'already as small as it gets';
    if (shot.optimization === 'unavailable') return 'as it came out, because no optimizer is bound';
    return 'as it came out of the browser';
}

export function CloudflareScreenshotDemoPage() {
    const locked = useDemoGate() !== null;
    const [path, setPath] = useState('/');
    const [format, setFormat] = useState<Format>('webp');
    const [quality, setQuality] = useState(80);
    const [width, setWidth] = useState(1280);
    const [height, setHeight] = useState(800);
    const [scale, setScale] = useState(1);
    const [theme, setTheme] = useState<'light' | 'dark'>('light');
    const [waitFor, setWaitFor] = useState('');
    const [optimize, setOptimize] = useState(true);
    const [waited, setWaited] = useState(0);

    const capture = useApiMutation<{ data: ScreenshotResponse }, ScreenshotInput>({
        endpoint: '/api/screenshot/capture',
        requestOptions: { timeout: 90_000 },
        // Said under the frame, not in the corner as well
        mutationOptions: { meta: { errorPresentation: 'inline' } },
    });
    const shot = capture.data?.data;
    const taken = capture.variables;
    const busy = capture.isPending;

    useEffect(() => {
        if (!busy) return;
        const from = Date.now();
        setWaited(0);
        const timer = setInterval(() => setWaited(Math.round((Date.now() - from) / 1000)), 1000);
        return () => clearInterval(timer);
    }, [busy]);

    const screen =
        Object.entries(SCREENS).find(([, one]) => one.width === width && one.height === height)?.[0] ?? 'own';

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (locked) return;
        capture.mutate({
            path,
            format,
            quality,
            width,
            height,
            scale,
            theme,
            optimize,
            ...(waitFor.trim() ? { waitFor: waitFor.trim() } : {}),
        });
    };

    const name = path.replace(/^\/|\/$/g, '').replace(/[^\w]+/g, '-') || 'home';
    const code = [
        '// From Node, with the Chrome on your machine. `pnpm gen:screenshots` runs a list like this one.',
        "import { runShots } from '@ottabase/screenshot/node';",
        '',
        'await runShots({',
        "    origin: 'http://127.0.0.1:3003',",
        "    outDir: 'docs/images',",
        ...(optimize ? [] : ['    optimizer: null,']),
        `    defaults: { format: '${format}', quality: ${quality}, scale: ${scale} },`,
        '    shots: [',
        '        {',
        `            name: ${literal(name)},`,
        `            path: ${literal(path)},`,
        `            width: ${width},`,
        `            height: ${height},`,
        ...(theme === 'dark' ? ["            theme: 'dark',"] : []),
        ...(waitFor.trim() ? [`            waitFor: ${literal(waitFor.trim())},`] : []),
        '        },',
        '        // A shot can type and click first',
        "        { name: 'search', path: '/', steps: [{ key: '/' }, { type: 'pricing' }] },",
        '    ],',
        '});',
    ].join('\n');

    // The frame has the shape of what was taken, or of what is about to be
    const shape =
        shot && taken && !busy ? { w: taken.width ?? width, h: taken.height ?? height } : { w: width, h: height };

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Any page of the app as a picture: for share cards, for docs, for a look at what changed." />

            <DemoAccountNote />

            <Stage
                title="Point it at a page"
                description={
                    locked
                        ? 'Set up a shot, and the code for it writes itself. The picture in the frame was taken this way.'
                        : 'A real browser opens the page, signed out, and takes the picture. On your machine that needs Chrome installed. It takes a few seconds.'
                }
                code={code}
                language="ts"
                bleed
            >
                <form
                    onSubmit={submit}
                    className="grid items-start gap-x-10 gap-y-8 p-4 sm:p-8 lg:grid-cols-[minmax(0,1fr)_17rem]"
                >
                    <div className="flex min-w-0 flex-col gap-3">
                        <div className="overflow-hidden rounded-xl border bg-card shadow-md">
                            <div className="flex items-center gap-2 border-b p-2">
                                <Input
                                    aria-label="Page to take"
                                    value={path}
                                    onChange={(event) => setPath(event.target.value)}
                                    placeholder="/blog"
                                    className="font-mono text-[0.8125rem]"
                                    spellCheck={false}
                                    autoComplete="off"
                                />
                                {locked ? (
                                    <DemoAccountButton>Create an account to take it</DemoAccountButton>
                                ) : (
                                    <Button type="submit" loading={busy} disabled={!path.trim()}>
                                        <Aperture />
                                        Take it
                                    </Button>
                                )}
                            </div>
                            <div className="grid min-h-72 place-items-center bg-background p-4 sm:p-6">
                                <div
                                    className="relative grid max-h-[32rem] max-w-full place-items-center overflow-hidden rounded-md border border-input bg-card transition-[aspect-ratio] duration-slow ease-theme"
                                    style={{
                                        aspectRatio: `${shape.w} / ${shape.h}`,
                                        width: shape.w >= shape.h ? '100%' : `${(shape.w / shape.h) * 32}rem`,
                                    }}
                                >
                                    {shot && !busy ? (
                                        <img
                                            key={shot.dataUrl.length}
                                            src={shot.dataUrl}
                                            alt={`The page ${taken?.path ?? path}`}
                                            className="size-full animate-in object-cover object-top duration-slow ease-theme fade-in"
                                        />
                                    ) : busy ? (
                                        <div className="flex w-52 flex-col items-center gap-3 text-center">
                                            <Progress value={null} className="h-1" aria-label="Taking the picture" />
                                            <p className="text-sm tabular-nums text-muted-foreground">
                                                {waited < 4 ? 'Opening a browser' : 'Waiting for the page'}, {waited} s
                                            </p>
                                        </div>
                                    ) : locked && width === SAMPLE.width && height === SAMPLE.height ? (
                                        <img
                                            src={SAMPLE.src}
                                            width={SAMPLE.width}
                                            height={SAMPLE.height}
                                            alt="The front page of this app"
                                            className="size-full object-cover object-top"
                                        />
                                    ) : (
                                        <p className="px-4 text-center text-sm tabular-nums text-muted-foreground">
                                            {width.toLocaleString('en-US')} by {height.toLocaleString('en-US')}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div
                            className="flex min-h-9 flex-wrap items-center justify-between gap-3 text-sm"
                            aria-live="polite"
                        >
                            {shot && !busy ? (
                                <>
                                    <p className="text-muted-foreground">
                                        <span className="font-medium text-foreground">
                                            {FORMATS[shot.format as Format] ?? shot.format},{' '}
                                            {formatFileSize(shot.bytes)}
                                        </span>{' '}
                                        at {shot.width.toLocaleString('en-US')} by {shot.height.toLocaleString('en-US')}
                                        , {saved(shot)}
                                    </p>
                                    <Button asChild variant="outline" size="sm">
                                        <a href={shot.dataUrl} download={`${name}.${shot.format}`}>
                                            <Download className="draw-line" />
                                            Download
                                        </a>
                                    </Button>
                                </>
                            ) : (
                                <div className="flex flex-wrap items-center gap-x-1">
                                    <span className="pr-1 text-muted-foreground">Try</span>
                                    {PLACES.map((place) => (
                                        <Button
                                            key={place}
                                            variant="ghost"
                                            size="sm"
                                            className="px-2 font-mono text-[0.8125rem]"
                                            onClick={() => setPath(place)}
                                        >
                                            {place}
                                        </Button>
                                    ))}
                                </div>
                            )}
                        </div>
                        {capture.error && !busy && (
                            <Alert variant="destructive">
                                <AlertDescription>
                                    {isApiError(capture.error) && capture.error.status
                                        ? capture.error.message
                                        : 'The app did not answer. Try again in a moment.'}
                                </AlertDescription>
                            </Alert>
                        )}
                    </div>

                    <FieldGroup className="gap-5">
                        <Field>
                            <FieldLabel htmlFor="shot-width">Screen</FieldLabel>
                            <ToggleGroup
                                type="single"
                                value={screen}
                                onValueChange={(next) => {
                                    const picked = SCREENS[next as keyof typeof SCREENS];
                                    if (!picked) return;
                                    setWidth(picked.width);
                                    setHeight(picked.height);
                                }}
                                aria-label="Screen"
                                className="w-full [&>button]:flex-1"
                            >
                                {Object.entries(SCREENS).map(([value, one]) => (
                                    <ToggleGroupItem key={value} value={value}>
                                        {one.label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                <NumberInput
                                    id="shot-width"
                                    aria-label="Width"
                                    min={320}
                                    max={1920}
                                    decimalScale={0}
                                    value={width}
                                    onChange={(value) => setWidth(value ?? 320)}
                                />
                                <span className="text-sm text-muted-foreground">by</span>
                                <NumberInput
                                    aria-label="Height"
                                    min={240}
                                    max={1920}
                                    decimalScale={0}
                                    value={height}
                                    onChange={(value) => setHeight(value ?? 240)}
                                />
                            </div>
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                            <Field>
                                <FieldLabel htmlFor="shot-theme">Theme</FieldLabel>
                                <NativeSelect
                                    id="shot-theme"
                                    wrapperClassName="w-full"
                                    value={theme}
                                    onChange={(event) => setTheme(event.target.value as 'light' | 'dark')}
                                >
                                    <NativeSelectOption value="light">Light</NativeSelectOption>
                                    <NativeSelectOption value="dark">Dark</NativeSelectOption>
                                </NativeSelect>
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="shot-scale">Sharpness</FieldLabel>
                                <NativeSelect
                                    id="shot-scale"
                                    wrapperClassName="w-full"
                                    value={String(scale)}
                                    onChange={(event) => setScale(Number(event.target.value))}
                                >
                                    <NativeSelectOption value="1">1x</NativeSelectOption>
                                    <NativeSelectOption value="1.5">1.5x</NativeSelectOption>
                                    <NativeSelectOption value="2">2x</NativeSelectOption>
                                </NativeSelect>
                            </Field>
                        </div>
                        <Field>
                            <FieldLabel>Save as</FieldLabel>
                            <ToggleGroup
                                type="single"
                                value={format}
                                onValueChange={(next) => next && setFormat(next as Format)}
                                aria-label="Save as"
                                className="w-full [&>button]:flex-1"
                            >
                                {Object.entries(FORMATS).map(([value, label]) => (
                                    <ToggleGroupItem key={value} value={value}>
                                        {label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </Field>
                        <Field>
                            <div className="flex items-baseline justify-between">
                                <FieldLabel htmlFor="shot-quality">Quality</FieldLabel>
                                <span className="text-sm tabular-nums text-muted-foreground">
                                    {format === 'png' ? 'PNG keeps everything' : quality}
                                </span>
                            </div>
                            <Slider
                                id="shot-quality"
                                aria-label="Quality"
                                min={1}
                                max={100}
                                disabled={format === 'png'}
                                value={[quality]}
                                onValueChange={([next]) => setQuality(next)}
                            />
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="shot-wait">Wait until it says</FieldLabel>
                            <Input
                                id="shot-wait"
                                placeholder="Latest posts"
                                value={waitFor}
                                onChange={(event) => setWaitFor(event.target.value)}
                            />
                        </Field>
                        <Field orientation="horizontal" className="justify-between">
                            <FieldLabel htmlFor="shot-optimize">Make the file smaller</FieldLabel>
                            <Switch id="shot-optimize" checked={optimize} onCheckedChange={setOptimize} />
                        </Field>
                    </FieldGroup>
                </form>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'On Cloudflare or at home',
                        text: 'The Worker uses Browser Rendering. A Node script uses the Chrome you have. The options are the same.',
                    },
                    {
                        title: 'Only this app',
                        text: 'It takes a path, never an address, so nobody can point your browser at somebody else’s site.',
                    },
                    {
                        title: 'Pictures that keep up',
                        text: 'The docs’ own screenshots come from a list in the repo. Run it again and only the ones that changed are written.',
                    },
                ]}
            />
        </div>
    );
}
