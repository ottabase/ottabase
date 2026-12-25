/**
 * Cropper demo: a photo already on the stage, and what comes out of it beside it, redrawn as the crop moves.
 */
import { Button, Slider, Spinner, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import type { CropperState, CropShape } from '@ottabase/ui-cropper';
import { Cropper } from '@ottabase/ui-cropper';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import '@ottabase/ui-cropper/styles.css';

/** Courtyard, Lisbon, by niklas schoenberger on Unsplash. */
const PHOTO = 'https://images.unsplash.com/photo-1602128110234-2d11c0aaadfe?w=1400&q=70&fm=jpg';

interface Crop {
    url: string;
    width: number;
    height: number;
    size: number;
}

export function CropperDemoPage() {
    const containerRef = useRef<HTMLDivElement>(null);
    const cropperRef = useRef<Cropper | null>(null);
    const [state, setState] = useState<CropperState | null>(null);
    const [crop, setCrop] = useState<Crop | null>(null);
    /** The sample photo comes from another site and may not arrive. */
    const [missing, setMissing] = useState(false);

    // Live options
    const [shape, setShape] = useState<CropShape>('rect');
    const [height, setHeight] = useState(380);
    // Construction options (remount)
    const [straighten, setStraighten] = useState(true);
    const [presets, setPresets] = useState(true);

    const type = shape === 'circle' ? 'image/png' : 'image/jpeg';

    // Live options are read through a ref at mount so changing them never remounts.
    const liveRef = useRef({ shape, height });
    liveRef.current = { shape, height };

    useEffect(() => {
        if (!containerRef.current) return;
        const cropper = new Cropper(containerRef.current, {
            ...liveRef.current,
            aspectRatio: 4 / 3,
            aspectPresets: presets ? undefined : false,
            straighten,
            onChange: setState,
            onImageLoad: () => setMissing(false),
            onError: () => setMissing(true),
        });
        cropperRef.current = cropper;
        cropper.loadFromUrl(PHOTO);
        return () => {
            cropper.destroy();
            cropperRef.current = null;
            setState(null);
        };
    }, [presets, straighten]);

    useEffect(() => cropperRef.current?.setShape(shape), [shape]);
    useEffect(() => cropperRef.current?.setHeight(height), [height]);

    // The result follows the crop, a moment after the hand stops
    useEffect(() => {
        if (!state?.hasImage) return;
        let left = false;
        const timer = setTimeout(() => {
            const { width, height: tall } = state.output;
            cropperRef.current
                ?.getBlob(type, 0.92)
                .then((blob) => {
                    if (left) return;
                    setCrop({ url: URL.createObjectURL(blob), width, height: tall, size: blob.size });
                })
                .catch(() => undefined);
        }, 180);
        return () => {
            left = true;
            clearTimeout(timer);
        };
    }, [state, type]);
    useEffect(() => () => void (crop && URL.revokeObjectURL(crop.url)), [crop]);

    const code = `const cropper = new Cropper(element, {
    aspectRatio: 4 / 3,${shape === 'circle' ? "\n    shape: 'circle'," : ''}${presets ? '' : '\n    aspectPresets: false,'}${straighten ? '\n    straighten: true,' : ''}
    height: ${height},
});
cropper.loadFromUrl(photo);

const blob = await cropper.getBlob('${type}');`;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="The frame stays where it is and the photo moves under it, so what you see in the frame is what you get." />

            <Stage
                title="Drag the photo, turn the dial"
                description="Scroll or pinch to zoom. Choose Free to pull the frame itself into shape."
                bleed
                className="grid lg:grid-cols-[minmax(0,1fr)_19rem]"
                code={code}
                language="ts"
                controls={
                    <>
                        <StageControl label="Frame">
                            <ToggleGroup
                                type="single"
                                value={shape}
                                onValueChange={(value) => value && setShape(value as CropShape)}
                                aria-label="Frame"
                            >
                                <ToggleGroupItem value="rect">Straight</ToggleGroupItem>
                                <ToggleGroupItem value="circle">Round</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Dial" htmlFor="crop-dial">
                            <Switch id="crop-dial" checked={straighten} onCheckedChange={setStraighten} />
                        </StageControl>
                        <StageControl label="Aspects" htmlFor="crop-aspects">
                            <Switch id="crop-aspects" checked={presets} onCheckedChange={setPresets} />
                        </StageControl>
                        <StageControl label="Height">
                            <Slider
                                className="w-32"
                                aria-label="Height of the stage in pixels"
                                value={[height]}
                                onValueChange={([value]) => setHeight(value ?? 380)}
                                min={240}
                                max={560}
                                step={20}
                            />
                        </StageControl>
                    </>
                }
            >
                <div className="min-w-0 bg-card p-4 sm:p-6">
                    <div ref={containerRef} />
                </div>
                <div className="flex min-w-0 flex-col gap-4 border-t p-4 sm:p-6 lg:border-l lg:border-t-0">
                    <h3 className="text-sm font-medium">What comes out</h3>
                    <div className="grid min-h-48 flex-1 place-items-center">
                        {crop ? (
                            <img
                                src={crop.url}
                                alt="The cropped photo"
                                className={`max-h-64 max-w-full object-contain shadow-md ${shape === 'circle' ? 'rounded-[50%]' : 'rounded-sm'}`}
                            />
                        ) : missing ? (
                            <p className="max-w-[24ch] text-center text-sm text-muted-foreground">
                                Drop a photo of your own to see it here.
                            </p>
                        ) : (
                            <Spinner className="size-5" />
                        )}
                    </div>
                    <div className="flex items-center justify-between gap-3">
                        <p className="text-[0.8125rem] leading-snug tabular-nums text-muted-foreground">
                            {crop && (
                                <>
                                    <span className="block font-medium text-foreground">
                                        {crop.width} by {crop.height}
                                    </span>
                                    {type === 'image/png' ? 'PNG' : 'JPEG'}, {Math.round(crop.size / 1024)} KB
                                </>
                            )}
                        </p>
                        <Button variant="outline" size="sm" asChild={Boolean(crop)} disabled={!crop}>
                            {crop ? (
                                <a href={crop.url} download={type === 'image/png' ? 'crop.png' : 'crop.jpg'}>
                                    <Download className="draw-line" />
                                    Download
                                </a>
                            ) : (
                                'Download'
                            )}
                        </Button>
                    </div>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'All of it from the keyboard',
                        text: 'Arrow keys nudge the photo, with Shift by ten. Plus and minus zoom, R turns it, 0 starts over.',
                    },
                    {
                        title: 'Never an empty corner',
                        text: 'However you turn or drag it the photo covers the frame. Pull past the edge and it springs back.',
                    },
                    {
                        title: 'No framework needed',
                        text: 'One class that takes an element. It works in React, in another framework, or in a plain page.',
                    },
                ]}
            />
        </div>
    );
}
