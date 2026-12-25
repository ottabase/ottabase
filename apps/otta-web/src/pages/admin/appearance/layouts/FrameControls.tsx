import type { LayoutConfig } from '@ottabase/ottalayout';
import { ToggleGroup, ToggleGroupItem, cn } from '@ottabase/ui';
import type { ReactNode } from 'react';
import { SwitchRow } from '../brand/panels/bits';
import type { FramePart } from './FrameDrawing';
import { accountIn, headerStays, linksIn } from './frame';

type Choices<T extends string> = Array<[value: T, label: string]>;

export const HEADERS: Choices<LayoutConfig['header']> = [
    ['topbar', 'Full'],
    ['sidebar', 'No links'],
    ['minimal', 'Small'],
    ['none', 'None'],
];
export const LINKS: Choices<LayoutConfig['navigation']> = [
    ['topbar', 'In the header'],
    ['sidebar', 'Down the side'],
    ['drawer', 'Behind a button'],
    ['none', 'Nowhere'],
];
export const WIDTHS: Choices<LayoutConfig['contentWidth']> = [
    ['xs', '576'],
    ['sm', '768'],
    ['md', '1024'],
    ['lg', '1280'],
    ['xl', '1536'],
    ['full', 'Full'],
];
const ROOM: Choices<LayoutConfig['density']> = [
    ['compact', 'Tight'],
    ['comfy', 'Normal'],
    ['spacious', 'Airy'],
];
const MARGINS: Choices<NonNullable<LayoutConfig['containerPadding']>> = [
    ['none', 'None'],
    ['sm', '8'],
    ['md', '16'],
    ['lg', '32'],
];
const RAILS: Choices<NonNullable<LayoutConfig['sidebarWidth']>> = [
    ['narrow', '192'],
    ['standard', '256'],
    ['wide', '320'],
];

/** Every setting the shell reads, in the words of what it does. Touching a group lights its part of the drawing. */
export function FrameControls({
    config,
    onChange,
    onTouch,
}: {
    config: LayoutConfig;
    onChange: (config: LayoutConfig) => void;
    onTouch?: (part: FramePart | null) => void;
}) {
    const set = (change: Partial<LayoutConfig>) => onChange({ ...config, ...change });
    const touch = (part: FramePart) => ({
        onPointerEnter: () => onTouch?.(part),
        onPointerLeave: () => onTouch?.(null),
        onFocus: () => onTouch?.(part),
        onBlur: () => onTouch?.(null),
    });
    const links = linksIn(config);
    const noAccount = accountIn({ ...config, floatingAccount: false }) === null;

    return (
        <div className="@container flex flex-col gap-7">
            <div {...touch('header')} className="flex flex-col gap-4">
                <Pick label="Header" value={config.header} choices={HEADERS} onPick={(header) => set({ header })} />
                {config.header !== 'none' && (
                    <SwitchRow
                        label="Header stays while you scroll"
                        checked={headerStays(config)}
                        onChange={(headerSticky) => set({ headerSticky })}
                    />
                )}
            </div>

            <div {...touch('links')} className="flex flex-col gap-4">
                <Pick
                    label="Links"
                    value={config.navigation}
                    choices={LINKS}
                    onPick={(navigation) => set({ navigation })}
                    note={
                        config.navigation === 'topbar' && links === 'nowhere'
                            ? config.header === 'none'
                                ? 'There is no header to put them in.'
                                : 'This header only shows links when a menu is placed in it.'
                            : undefined
                    }
                />
                {links === 'rail' && (
                    <Pick
                        label="Width of the side, in pixels"
                        value={config.sidebarWidth ?? 'standard'}
                        choices={RAILS}
                        onPick={(sidebarWidth) => set({ sidebarWidth })}
                    />
                )}
            </div>

            <div {...touch('content')} className="flex flex-col gap-4">
                <Pick
                    label="Content width, in pixels"
                    value={config.contentWidth}
                    choices={WIDTHS}
                    onPick={(contentWidth) => set({ contentWidth })}
                    note={
                        links === 'rail'
                            ? 'With links down the side the page fills what is left. This sets the footer.'
                            : undefined
                    }
                />
                <div className="grid gap-4 @sm:grid-cols-2">
                    <Pick
                        label="Room above and below"
                        value={config.density}
                        choices={ROOM}
                        onPick={(density) => set({ density })}
                        note={config.containerPadding === 'none' ? 'No margin means no room above either.' : undefined}
                    />
                    <Pick
                        label="Margin at the sides"
                        value={config.containerPadding ?? 'md'}
                        choices={MARGINS}
                        onPick={(containerPadding) => set({ containerPadding })}
                    />
                </div>
                <SwitchRow
                    label="Centre the page in the window"
                    hint="For a sign-in or a short message."
                    checked={config.centerContent ?? false}
                    onChange={(centerContent) => set({ centerContent })}
                />
            </div>

            <div {...touch('footer')}>
                <SwitchRow label="Footer" checked={config.footer} onChange={(footer) => set({ footer })} />
            </div>

            {/* No header, side or drawer: nothing holds the account menu unless the floating button does */}
            {noAccount && (
                <SwitchRow
                    label="Account button over the page"
                    hint="Without it people who are signed in have no Profile, Admin or Sign out here. Right for an embed, wrong for most pages."
                    checked={config.floatingAccount ?? false}
                    onChange={(floatingAccount) => set({ floatingAccount })}
                />
            )}
        </div>
    );
}

function Pick<T extends string>({
    label,
    value,
    choices,
    onPick,
    note,
}: {
    label: string;
    value: T;
    choices: Choices<T>;
    onPick: (value: T) => void;
    note?: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{label}</span>
            <ToggleGroup
                type="single"
                value={value}
                onValueChange={(next) => next && onPick(next as T)}
                aria-label={label}
                className={cn(
                    'grid w-full',
                    choices.length === 6
                        ? 'grid-cols-3 @xs:grid-cols-6'
                        : choices.length === 3
                          ? 'grid-cols-3'
                          : choices.some(([, name]) => name.length > 9)
                            ? 'grid-cols-2 @lg:grid-cols-4'
                            : 'grid-cols-4',
                )}
            >
                {choices.map(([id, name]) => (
                    <ToggleGroupItem key={id} value={id} className="px-1.5 tabular-nums">
                        {name}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
            {note && <p className="text-[0.8125rem] leading-snug text-muted-foreground">{note}</p>}
        </div>
    );
}
