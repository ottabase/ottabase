import {
    Button,
    cn,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyTitle,
    formatFileSize,
    RollingNumber,
    Skeleton,
    Slider,
    ToggleGroup,
    ToggleGroupItem,
    useElementSize,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { ImageUp } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { encode, paintSample, shrink } from './samplePicture';

/** The copies the files service asks the Images binding for, and what each is for. */
const SIZES = [
    { name: 'thumb', width: 160 },
    { name: 'card', width: 640 },
    { name: 'full', width: 1600 },
];

interface Copy {
    name: string;
    width: number;
    height: number;
    bytes: number;
    url: string;
}

type Source = { canvas: HTMLCanvasElement | ImageBitmap; blob: Blob };

async function makeCopies({ canvas, blob }: Source): Promise<Copy[]> {
    const copies: Copy[] = [];
    for (const { name, width } of SIZES) {
        // A copy as wide as the original would be the original again
        if (width >= canvas.width) continue;
        const small = shrink(canvas, width);
        const out = await encode(small, 'image/webp', 0.8);
        copies.push({ name, width, height: small.height, bytes: out.size, url: URL.createObjectURL(out) });
    }
    copies.push({
        name: 'original',
        width: canvas.width,
        height: canvas.height,
        bytes: blob.size,
        url: URL.createObjectURL(blob),
    });
    return copies;
}

export function CloudflareImagesDemoPage() {
    const [copies, setCopies] = useState<Copy[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [box, setBox] = useState(300);
    const [density, setDensity] = useState(1);
    const [name, setName] = useState('hills.jpg');
    const { ref: room, width: roomWidth } = useElementSize();
    const picker = useRef<HTMLInputElement>(null);
    const turn = useRef(0);
    const forget = useCallback(() => void turn.current++, []);

    const load = useCallback(async (file?: File) => {
        const mine = ++turn.current;
        setCopies(null);
        setFailed(false);
        try {
            let source: Source;
            if (file) source = { canvas: await createImageBitmap(file), blob: file };
            else {
                const canvas = paintSample();
                source = { canvas, blob: await encode(canvas, 'image/jpeg', 0.9) };
            }
            const made = await makeCopies(source);
            if (mine !== turn.current) made.forEach((copy) => URL.revokeObjectURL(copy.url));
            else setCopies(made);
        } catch {
            if (mine === turn.current) setFailed(true);
        }
    }, []);

    useEffect(() => {
        // After the page itself has been drawn: painting a big picture takes a moment
        const timer = setTimeout(() => void load(), 60);
        return () => {
            clearTimeout(timer);
            forget();
        };
    }, [load, forget]);
    useEffect(() => () => copies?.forEach((copy) => URL.revokeObjectURL(copy.url)), [copies]);

    // The stage is the widest a box can be, and a phone's is narrow
    const widest = Math.min(660, Math.floor(roomWidth / 10) * 10 || 660);
    const shown = Math.min(box, widest);
    const needs = shown * density;
    const original = copies?.at(-1);
    // What a browser does with a srcset: the narrowest copy that is wide enough, or else the widest there is
    const picked = copies?.find((copy) => copy.width >= needs) ?? original;
    const code = [
        '{/* `file` is what an upload gives back */}',
        '<img',
        '    src={file.url}',
        '    srcSet={file.srcSet}',
        `    sizes="${shown}px"`,
        '    alt="Hills at the end of the day"',
        '/>',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="One upload, four files. Small copies are made as a picture arrives, and each screen takes the one that fits." />

            <Stage
                title="Change the box and see which copy is sent"
                description="The copies here are made by your browser at the sizes Ottabase uses, so nothing is uploaded. On an upload the Images binding makes them."
                code={code}
                controls={
                    <>
                        <StageControl label="Box">
                            <Slider
                                aria-label="Width of the box"
                                className="w-44"
                                min={60}
                                max={Math.max(80, widest)}
                                step={10}
                                value={[shown]}
                                onValueChange={([next]) => setBox(next)}
                            />
                            <span className="w-16 tabular-nums">{shown} px</span>
                        </StageControl>
                        <StageControl label="Screen">
                            <ToggleGroup
                                type="single"
                                value={String(density)}
                                onValueChange={(next) => next && setDensity(Number(next))}
                                aria-label="Screen"
                            >
                                <ToggleGroupItem value="1">Plain</ToggleGroupItem>
                                <ToggleGroupItem value="2">Sharp, 2x</ToggleGroupItem>
                                <ToggleGroupItem value="3">Phone, 3x</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <input
                            ref={picker}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            aria-label="Use a picture of your own"
                            tabIndex={-1}
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = '';
                                if (!file) return;
                                setName(file.name);
                                void load(file);
                            }}
                        />
                        <Button
                            variant="outline"
                            size="sm"
                            className="sm:ml-auto"
                            onClick={() => picker.current?.click()}
                        >
                            <ImageUp />
                            Use your own
                        </Button>
                    </>
                }
                bleed
            >
                <div ref={room} className="flex h-[31rem] items-center justify-center overflow-hidden p-6">
                    {failed ? (
                        <Empty variant="plain">
                            <EmptyTitle>That picture could not be read</EmptyTitle>
                            <EmptyDescription>Try a JPEG, a PNG or a WebP.</EmptyDescription>
                            <EmptyContent>
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setName('hills.jpg');
                                        void load();
                                    }}
                                >
                                    Back to the hills
                                </Button>
                            </EmptyContent>
                        </Empty>
                    ) : (
                        <div
                            className="max-h-full max-w-full overflow-hidden rounded-lg border bg-muted shadow-md"
                            style={{ width: shown, aspectRatio: original ? original.width / original.height : 1.5 }}
                        >
                            {picked ? (
                                <img
                                    src={picked.url}
                                    alt={`${name}, the ${picked.name} copy`}
                                    className="size-full object-cover"
                                />
                            ) : (
                                <Skeleton className="size-full rounded-none" />
                            )}
                        </div>
                    )}
                </div>
                <div className="border-t bg-card px-4 py-5 sm:px-6">
                    <p className="pb-4 text-sm" aria-live="polite">
                        {picked && original ? (
                            <>
                                {needs.toLocaleString('en-US')} pixels are needed, so the {picked.name}{' '}
                                {picked === original ? 'itself is sent: ' : 'copy is sent: '}
                                <span className="font-semibold tabular-nums">
                                    <RollingNumber value={formatFileSize(picked.bytes)} />
                                </span>
                                {picked !== original && <> instead of {formatFileSize(original.bytes)}</>}.
                            </>
                        ) : (
                            <span className="text-muted-foreground">
                                {failed ? 'No copies.' : 'Making the copies.'}
                            </span>
                        )}
                    </p>
                    <ul className="flex flex-col gap-1">
                        {(copies ?? SIZES.map((size): Copy => ({ ...size, height: 0, bytes: 0, url: '' }))).map(
                            (copy) => (
                                <li
                                    key={copy.name}
                                    data-picked={copy === picked || undefined}
                                    className="group grid grid-cols-[4.5rem_minmax(0,1fr)_5rem] items-center gap-4 rounded-md px-2 py-1.5 text-sm transition duration-normal ease-theme data-[picked]:bg-accent sm:grid-cols-[5rem_7rem_minmax(0,1fr)_5rem]"
                                >
                                    <span className="font-medium group-data-[picked]:text-accent-foreground">
                                        {copy.name}
                                    </span>
                                    <span className="hidden tabular-nums text-muted-foreground sm:block">
                                        {copy.height > 0
                                            ? `${copy.width.toLocaleString('en-US')} by ${copy.height.toLocaleString('en-US')}`
                                            : ''}
                                    </span>
                                    <span className="h-1.5 overflow-hidden rounded-full bg-secondary">
                                        <span
                                            className={cn(
                                                'block h-full min-w-0.5 rounded-full transition-[width] duration-slow ease-theme',
                                                copy === picked ? 'bg-primary' : 'bg-input',
                                            )}
                                            style={{ width: `${original ? (copy.bytes / original.bytes) * 100 : 0}%` }}
                                        />
                                    </span>
                                    <span className="text-right tabular-nums text-muted-foreground">
                                        {copy.bytes > 0 ? formatFileSize(copy.bytes) : ''}
                                    </span>
                                </li>
                            ),
                        )}
                    </ul>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Made once, on arrival',
                        text: 'Three widths and no others, so nobody can ask for a thousand odd sizes on your bill.',
                    },
                    {
                        title: 'Nothing to do in the page',
                        text: 'Avatars, the media library and pictures in posts already carry their copies.',
                    },
                    {
                        title: 'It works without it',
                        text: (
                            <>
                                With no Images binding an upload keeps its original and every address points at that.
                                Local development makes the copies too, so you can{' '}
                                <Link
                                    to="/demo/cloudflare/file-upload"
                                    className="link-line font-medium text-foreground"
                                >
                                    try a real upload
                                </Link>
                                .
                            </>
                        ),
                    },
                ]}
            />
        </div>
    );
}
