import {
    LAYOUT_PRESETS,
    LAYOUT_PRESET_IDS,
    accountPlacement,
    mergeLayoutConfig,
    type LayoutConfig,
    type LayoutPresetId,
} from '@ottabase/ottalayout';
import type { LayoutTemplateItem } from '../brand/brandApi';

/** What the app's shell really does with a layout (`ottabase/components/ConfigurableLayout`), in numbers and words. */

export const CONTENT_PX: Record<LayoutConfig['contentWidth'], number> = {
    xs: 576,
    sm: 768,
    md: 1024,
    lg: 1280,
    xl: 1536,
    full: Number.POSITIVE_INFINITY,
};
export const RAIL_PX: Record<NonNullable<LayoutConfig['sidebarWidth']>, number> = {
    narrow: 192,
    standard: 256,
    wide: 320,
};
export const PAD_X: Record<NonNullable<LayoutConfig['containerPadding']>, number> = { none: 0, sm: 8, md: 16, lg: 32 };
export const PAD_Y: Record<LayoutConfig['density'], number> = { compact: 16, comfy: 40, spacious: 64 };

export type Where = 'header' | 'rail' | 'drawer' | 'nowhere';

/** Where the links end up. A frame can ask for them in a header it does not have; then they are nowhere. */
export function linksIn({ header, navigation }: Pick<LayoutConfig, 'header' | 'navigation'>): Where {
    if (navigation === 'sidebar') return 'rail';
    if (navigation === 'drawer') return 'drawer';
    if (navigation === 'topbar' && (header === 'topbar' || header === 'minimal')) return 'header';
    return 'nowhere';
}

export const headerStays = (config: LayoutConfig) => config.header !== 'none' && (config.headerSticky ?? true);

/** Everything a frame is, in one short line: "Links in the header, 1280 px, footer". */
export function sayFrame(config: LayoutConfig): string {
    const links = linksIn(config);
    const said = [
        {
            header: 'Links in the header',
            rail: 'Links down the side',
            drawer: 'Links behind a button',
            nowhere: config.header === 'none' ? 'No header, no links' : 'Header, no links',
        }[links],
    ];
    if (links !== 'rail') {
        said.push(config.contentWidth === 'full' ? 'full width' : `${CONTENT_PX[config.contentWidth]} px`);
    }
    if (config.centerContent) said.push('centred');
    if (config.footer) said.push('footer');
    return said.join(', ');
}

const NAMES: Record<LayoutPresetId, string> = {
    'app-shell': 'App shell',
    homepage: 'Home page',
    landing: 'Landing',
    marketing: 'Marketing',
    docs: 'Docs',
    dashboard: 'Dashboard',
    settings: 'Settings',
    auth: 'Sign-in',
    minimal: 'Minimal',
    fullscreen: 'Full screen',
};
const ORDER = Object.keys(NAMES) as LayoutPresetId[];

/** A frame a rule can choose: one that ships with the app, or one made here. */
export interface Frame {
    id: string;
    name: string;
    config: LayoutConfig;
    /** The built-in frame a frame of your own started from. */
    base: LayoutPresetId;
    own: boolean;
}

export const isPreset = (id: string | null | undefined): id is LayoutPresetId =>
    !!id && (LAYOUT_PRESET_IDS as string[]).includes(id);

export const BUILT_IN_FRAMES: Frame[] = [...LAYOUT_PRESET_IDS]
    .sort((a, b) => ((ORDER.indexOf(a) + 1 || 99) as number) - (ORDER.indexOf(b) + 1 || 99))
    .map((id) => ({
        id,
        name: NAMES[id] ?? id,
        // Presets leave some fields to the shell; filled in here so a drawing and a form can read every one
        config: mergeLayoutConfig(LAYOUT_PRESETS[id].config, {
            ...LAYOUT_PRESETS[id].config,
            headerSticky: LAYOUT_PRESETS[id].config.headerSticky ?? LAYOUT_PRESETS[id].config.header === 'topbar',
        }),
        base: id,
        own: false,
    }));

export const builtIn = (id: string) => BUILT_IN_FRAMES.find((frame) => frame.id === id);

export function ownFrame(template: LayoutTemplateItem): Frame {
    const base = isPreset(template.componentKey) ? template.componentKey : 'app-shell';
    return {
        id: template.id,
        name: template.name,
        config: mergeLayoutConfig(template.config as Record<string, unknown>, builtIn(base)!.config),
        base,
        own: true,
    };
}

/** The settings of a frame that differ from another's, for a code sample that says only what matters. */
export function changedFrom(config: LayoutConfig, from: LayoutConfig): Partial<LayoutConfig> {
    return Object.fromEntries(
        Object.entries(config).filter(([key, value]) => value !== from[key as keyof LayoutConfig]),
    ) as Partial<LayoutConfig>;
}

export const accountIn = accountPlacement;
