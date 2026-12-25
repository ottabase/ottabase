import { BrandPreview, type PreviewScene } from '@/pages/admin/appearance/brand/BrandPreview';
import { KitPoster } from '@/pages/admin/appearance/brand/KitPoster';
import { expandPresetPreservingCursors, type ApiPresetShape } from '@/pages/admin/appearance/brand/presetUtils';
import { presetName } from '@/pages/admin/appearance/brand/studio';
import {
    applyBrandColour,
    channelsToHex,
    hexToChannels,
    themeOf,
    type Scheme,
    type Tokens,
} from '@/pages/admin/appearance/brand/tokens';
import { PRESET_THEMES } from '@ottabase/brand-engine';
import { Button, ColorInput, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { Check, Columns2, Moon, PaintRoller, RotateCcw, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { KitSheet, type SheetPart } from './KitSheet';
import { paintApp } from './paintApp';

const PRESETS = PRESET_THEMES.map((preset) => ({
    id: preset.name,
    tokens: expandPresetPreservingCursors(preset as unknown as ApiPresetShape, '{}') as Tokens,
}));
const bothThemes = (tokens: Tokens) => ({ light: themeOf(tokens, 'light'), dark: themeOf(tokens, 'dark') });
const BRAND = { name: 'Kiln & Crumb' };

export function ThemingDemoPage() {
    const viewer: Scheme = useTheme().resolvedTheme === 'dark' ? 'dark' : 'light';
    const [preset, setPreset] = useState('rose');
    const [colour, setColour] = useState<string | null>(null);
    const [scene, setScene] = useState<PreviewScene>('app');
    const [chosenShow, setShow] = useState<Scheme | 'both' | null>(null);
    const show = chosenShow ?? viewer;
    const [part, setPart] = useState<SheetPart>('colour');
    const [painted, setPainted] = useState(false);
    const paintButton = useRef<HTMLButtonElement>(null);

    const themes = useMemo(() => {
        const base = PRESETS.find((item) => item.id === preset)!.tokens;
        const channels = colour && hexToChannels(colour);
        return bothThemes(channels ? applyBrandColour(base, channels, 'both') : base);
    }, [preset, colour]);
    const posters = useMemo(
        () => PRESETS.map(({ id, tokens }) => ({ id, theme: themeOf(tokens, viewer, id) })),
        [viewer],
    );

    // Paint that is on follows what is chosen, and comes off with the page
    useEffect(() => {
        if (painted) paintApp(themes, null);
    }, [painted, themes]);
    useEffect(() => () => paintApp(null), []);

    const primary = channelsToHex(themes.light.colors.primary);
    const code = JSON.stringify(
        {
            themePresetId: preset,
            tokensJson: colour
                ? {
                      color: {
                          light: { primary: themes.light.colors.primary },
                          dark: { primary: themes.dark.colors.primary },
                      },
                  }
                : {},
        },
        null,
        4,
    );

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="A brand kit lives in the database and paints the app while it runs. Pick one below, then paint this whole page with it." />

            <Stage
                title="Try one on"
                bleed
                darkSwitch={false}
                code={`// PUT /api/brand/kits/:id\n${code}`}
                language="json"
                controls={
                    <>
                        <Button
                            ref={paintButton}
                            variant={painted ? 'outline' : 'default'}
                            onClick={() => {
                                paintApp(painted ? null : themes, paintButton.current);
                                setPainted(!painted);
                            }}
                        >
                            {painted ? <RotateCcw className="draw-line" /> : <PaintRoller className="draw-line" />}
                            {painted ? 'Put the app back' : 'Paint the whole app'}
                        </Button>
                        <StageControl label="Your colour">
                            <ColorInput
                                value={colour ?? primary}
                                onChange={setColour}
                                aria-label="Your colour as hex"
                                pickerLabel="Pick your colour"
                                className="w-32"
                            />
                        </StageControl>
                        <div className="ml-auto flex flex-wrap items-center gap-2">
                            <ToggleGroup
                                type="single"
                                value={scene}
                                onValueChange={(value) => value && setScene(value as PreviewScene)}
                                aria-label="What to look at"
                            >
                                <ToggleGroupItem value="app">App</ToggleGroupItem>
                                <ToggleGroupItem value="page">Page</ToggleGroupItem>
                                <ToggleGroupItem value="parts">Parts</ToggleGroupItem>
                            </ToggleGroup>
                            <ToggleGroup
                                type="single"
                                value={show}
                                onValueChange={(value) => value && setShow(value as typeof show)}
                                aria-label="Light or dark"
                            >
                                <ToggleGroupItem value="light" aria-label="Light" title="Light">
                                    <Sun className="draw-line" />
                                </ToggleGroupItem>
                                <ToggleGroupItem value="dark" aria-label="Dark" title="Dark">
                                    <Moon className="draw-line" />
                                </ToggleGroupItem>
                                <ToggleGroupItem
                                    value="both"
                                    aria-label="Side by side"
                                    title="Side by side"
                                    className="max-sm:hidden"
                                >
                                    <Columns2 className="draw-line" />
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </div>
                    </>
                }
            >
                <div
                    role="group"
                    aria-label="Kits"
                    className="flex gap-3 overflow-x-auto border-b px-5 pb-3 pt-4 [scrollbar-width:thin]"
                >
                    {posters.map(({ id, theme }) => (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={preset === id}
                            onClick={() => {
                                setPreset(id);
                                setColour(null);
                            }}
                            className="group/poster flex w-32 shrink-0 flex-col gap-1.5 rounded-lg text-left text-[0.8125rem] font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-pressed:text-foreground"
                        >
                            <KitPoster
                                theme={theme}
                                scheme={viewer}
                                className="rounded-lg shadow-[0_0_0_1px_hsl(var(--border))] transition duration-normal ease-theme group-hover/poster:-translate-y-0.5"
                            />
                            <span className="flex h-5 items-center gap-1">
                                {preset === id && <Check className="draw-in size-3.5 text-primary" />}
                                {presetName(id)}
                            </span>
                        </button>
                    ))}
                </div>
                <div className="h-[34rem] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
                    <BrandPreview themes={themes} show={show} scene={scene} brand={BRAND} />
                </div>
            </Stage>

            <Stage
                title="What a kit is made of"
                description="Every value the kit above resolves to. Press a colour to copy it."
                bleed
                darkSwitch={false}
                controls={
                    <ToggleGroup
                        type="single"
                        value={part}
                        onValueChange={(value) => value && setPart(value as SheetPart)}
                        aria-label="Part of the kit"
                    >
                        <ToggleGroupItem value="colour">Colour</ToggleGroupItem>
                        <ToggleGroupItem value="type">Type</ToggleGroupItem>
                        <ToggleGroupItem value="shape">Shape</ToggleGroupItem>
                        <ToggleGroupItem value="motion">Motion</ToggleGroupItem>
                    </ToggleGroup>
                }
            >
                <KitSheet
                    theme={themes[show === 'both' ? viewer : show]}
                    scheme={show === 'both' ? viewer : show}
                    part={part}
                />
            </Stage>

            <Facts
                items={[
                    {
                        title: 'No build, no deploy',
                        text: 'Kits are rows in D1. Saving one repaints every open page on its next load, from the edge.',
                    },
                    {
                        title: 'One kit per address',
                        text: 'Give /shop its own look and leave /docs alone. An address can also change a single value of its kit.',
                    },
                    {
                        title: 'Set one colour',
                        text: 'Hover, pressed, soft, line, text and focus are worked out from it, for the light and for the dark.',
                    },
                ]}
            />
        </div>
    );
}
