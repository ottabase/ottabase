import type { LayoutConfig } from '@ottabase/ottalayout';
import { cn } from '@ottabase/ui';
import type { CSSProperties, ReactNode } from 'react';
import { CONTENT_PX, PAD_X, PAD_Y, RAIL_PX, accountIn, headerStays, linksIn, sayFrame } from './frame';

export type FramePart = 'header' | 'links' | 'content' | 'footer';

const WINDOW = { wide: [1440, 900], phone: [390, 760] } as const;
const MOVE = 'transition-all duration-slow ease-theme';
const PART =
    'absolute overflow-hidden data-[lit]:z-10 data-[lit]:shadow-[inset_0_0_0_max(1.5px,0.35cqw)_hsl(var(--primary))]';

/**
 * A layout drawn to scale: a 1440 px window (or a phone) in the shape the shell would give it. Every part is always
 * there, only resized, so one frame turns into the next instead of being swapped for it. With `scrolls`, resting on it
 * scrolls the page inside: a header that stays, stays. Colours are tokens, so a `KitScope` around it paints it.
 */
export function FrameDrawing({
    config,
    size = 'wide',
    scrolls,
    lit,
    onPart,
    className,
}: {
    config: LayoutConfig;
    size?: 'wide' | 'phone';
    scrolls?: boolean;
    /** The part a control is about, outlined while the control is touched. */
    lit?: FramePart | null;
    /** Makes the parts buttons. `say` names what pressing one does. */
    onPart?: { press: (part: FramePart) => void; say: (part: FramePart) => string };
    className?: string;
}) {
    const [w, h] = WINDOW[size];
    const phone = size === 'phone';
    /** Pixels of the real window, in this drawing's own scale. */
    const u = (px: number) => `${(px / w) * 100}cqw`;

    const links = linksIn(config);
    const account = accountIn(config);
    const hasHeader = config.header !== 'none';
    const headerH = hasHeader ? 64 : 0;
    const rail = links === 'rail';
    // On a phone the rail is a strip under the header
    const railW = !rail ? 0 : phone ? w : RAIL_PX[config.sidebarWidth ?? 'standard'];
    const railH = rail && phone ? 56 : 0;
    const footerH = config.footer ? (phone ? 150 : 116) : 0;
    const left = phone ? 0 : railW;
    const top = headerH + railH;
    const room = w - left;
    const column = rail ? room : Math.min(room, CONTENT_PX[config.contentWidth]);
    const padX = PAD_X[config.containerPadding ?? 'md'];
    const padY = config.containerPadding === 'none' ? 0 : PAD_Y[config.density];
    const foot = Math.min(w, CONTENT_PX[config.contentWidth]);
    const away = scrolls && !headerStays(config);
    const button = links === 'drawer' || (phone && links === 'header');

    // Links that are not down the side are the header's
    const about = lit === 'links' && links !== 'rail' ? 'header' : lit;
    const isLit = (name: FramePart) => about === name || undefined;
    const press = (name: FramePart, label?: string) =>
        onPart && (
            <button
                type="button"
                aria-label={label ?? onPart.say(name)}
                title={onPart.say(name)}
                onClick={() => onPart.press(name)}
                className="absolute inset-0 z-10 rounded-[inherit] transition duration-fast ease-theme hover:shadow-[inset_0_0_0_max(1.5px,0.35cqw)_hsl(var(--primary))] focus-visible:outline-offset-[-3px]"
            />
        );

    return (
        <div
            role={onPart ? 'group' : 'img'}
            aria-label={sayFrame(config)}
            data-frame={size}
            className={cn(
                '@container group/frame relative isolate overflow-hidden rounded-lg border bg-background',
                MOVE,
                className,
            )}
            style={{ aspectRatio: `${w} / ${h}` }}
        >
            {/* The page. Behind the header, above the footer, and longer than the window */}
            <div
                data-lit={isLit('content')}
                className={cn(PART, MOVE)}
                style={{ left: u(left), right: 0, top: u(top), bottom: u(footerH) }}
            >
                <div
                    className={cn(
                        'mx-auto flex h-full flex-col',
                        MOVE,
                        scrolls && !config.centerContent && 'group-hover/frame:-translate-y-[var(--scroll)]',
                        config.centerContent && 'items-center justify-center',
                    )}
                    style={
                        {
                            '--scroll': u(phone ? 200 : 290),
                            width: u(column),
                            padding: `${u(padY)} ${u(padX)}`,
                            gap: u(config.density === 'compact' ? 18 : config.density === 'comfy' ? 26 : 36),
                        } as CSSProperties
                    }
                >
                    {config.centerContent ? (
                        <SignInCard u={u} phone={phone} />
                    ) : (
                        <Page u={u} phone={phone} flat={padX === 0} />
                    )}
                </div>
                {press('content')}
            </div>

            <div
                data-lit={isLit('footer')}
                className={cn(PART, MOVE, 'bottom-0 left-0 right-0 border-t bg-background')}
                style={{ height: u(footerH), opacity: config.footer ? 1 : 0 }}
            >
                <div
                    className={cn('mx-auto flex justify-between', MOVE)}
                    style={{ width: u(foot), padding: `${u(26)} ${u(phone ? 16 : 20)}` }}
                >
                    <div className="flex flex-col" style={{ gap: u(12) }}>
                        <Line u={u} w={120} h={12} strong />
                        <Line u={u} w={84} h={9} />
                    </div>
                    <div className="flex" style={{ gap: u(24) }}>
                        {(phone ? [44, 52] : [44, 60, 48]).map((width) => (
                            <Line key={width} u={u} w={width} h={9} />
                        ))}
                    </div>
                </div>
                {config.footer && press('footer')}
            </div>

            <div
                data-lit={isLit('links')}
                className={cn(PART, MOVE, 'left-0 bg-sidebar', phone ? 'border-b' : 'border-r')}
                style={{
                    top: u(headerH),
                    width: u(railW),
                    // The footer runs the whole width, under the side
                    height: phone ? u(railH) : `calc(100% - ${u(headerH + footerH)})`,
                    opacity: rail ? 1 : 0,
                }}
            >
                <div
                    className={cn('flex h-full', phone ? 'items-center' : 'flex-col')}
                    style={{ padding: u(14), gap: u(6) }}
                >
                    {[70, 96, 60, 84, 74].slice(0, phone ? 3 : 5).map((width, index) => (
                        <span
                            key={width}
                            className={cn('flex shrink-0 items-center', index === 1 && 'bg-accent')}
                            style={{ height: u(34), padding: `0 ${u(12)}`, borderRadius: u(8) }}
                        >
                            <Line
                                u={u}
                                w={phone ? width * 0.7 : width}
                                h={10}
                                tone={index === 1 ? 'bg-primary' : undefined}
                            />
                        </span>
                    ))}
                    {account === 'sidebar' && (
                        <span className={cn('flex items-center', phone ? 'ml-auto' : 'mt-auto')} style={{ gap: u(10) }}>
                            <Face u={u} />
                            {!phone && <Line u={u} w={80} h={10} />}
                        </span>
                    )}
                </div>
                {rail && press('links')}
            </div>

            <div
                data-lit={isLit('header')}
                className={cn(
                    PART,
                    MOVE,
                    'left-0 right-0 top-0 border-b bg-background',
                    away && 'group-hover/frame:-translate-y-full',
                )}
                style={{ height: u(headerH), opacity: hasHeader ? 1 : 0 }}
            >
                <div className="flex h-full items-center" style={{ padding: `0 ${u(20)}`, gap: u(12) }}>
                    <span
                        className={cn('overflow-hidden', MOVE)}
                        style={{ width: u(button ? 20 : 0), marginRight: button ? 0 : u(-12) }}
                    >
                        <MenuLines u={u} />
                    </span>
                    <span className="shrink-0 bg-primary" style={{ width: u(24), height: u(24), borderRadius: u(6) }} />
                    <Line u={u} w={phone ? 90 : 118} h={13} strong />
                    <span
                        className={cn('relative flex items-center', MOVE)}
                        style={{ gap: u(4), marginLeft: u(14), opacity: links === 'header' && !phone ? 1 : 0 }}
                    >
                        {[44, 58, 50, 40].map((width, index) => (
                            <span
                                key={width}
                                className={cn('flex items-center', index === 1 && 'bg-accent')}
                                style={{ height: u(32), padding: `0 ${u(11)}`, borderRadius: u(8) }}
                            >
                                <Line u={u} w={width} h={10} tone={index === 1 ? 'bg-primary' : undefined} />
                            </span>
                        ))}
                    </span>
                    <span className="ml-auto flex items-center" style={{ gap: u(12) }}>
                        <span
                            className={cn('border bg-card', MOVE)}
                            style={{ width: u(phone ? 32 : 170), height: u(32), borderRadius: u(9) }}
                        />
                        <Face u={u} />
                    </span>
                </div>
                {hasHeader && press('header')}
            </div>

            {/* A frame without a header keeps its button, and the account if it asks for one, over the page */}
            <span
                className={cn('absolute z-10 grid place-items-center border bg-card shadow-sm', MOVE)}
                style={{
                    left: u(16),
                    top: u(16),
                    width: u(44),
                    height: u(44),
                    borderRadius: u(10),
                    opacity: !hasHeader && links === 'drawer' ? 1 : 0,
                }}
            >
                <MenuLines u={u} />
            </span>
            <span
                className={cn('absolute z-10', MOVE)}
                style={{ right: u(16), top: u(16), opacity: account === 'floating' ? 1 : 0 }}
            >
                <Face u={u} size={44} />
            </span>
        </div>
    );
}

type Scale = (px: number) => string;

function Line({ u, w, h, strong, tone }: { u: Scale; w: number | string; h: number; strong?: boolean; tone?: string }) {
    return (
        <span
            className={cn('block shrink-0 rounded-full', tone ?? (strong ? 'bg-foreground' : 'bg-input'))}
            style={{ width: typeof w === 'number' ? u(w) : w, height: u(h) }}
        />
    );
}

const Face = ({ u, size = 30 }: { u: Scale; size?: number }) => (
    <span
        className="block shrink-0 rounded-full border border-input bg-secondary"
        style={{ width: u(size), height: u(size) }}
    />
);

const MenuLines = ({ u }: { u: Scale }) => (
    <span className="flex flex-col" style={{ gap: u(4) }}>
        {[0, 1, 2].map((index) => (
            <Line key={index} u={u} w={20} h={2.5} strong />
        ))}
    </span>
);

function Page({ u, phone, flat }: { u: Scale; phone: boolean; flat: boolean }) {
    const inset = flat ? { paddingLeft: u(phone ? 16 : 40) } : undefined;
    return (
        <>
            <span className="flex shrink-0 flex-col" style={{ gap: u(16), ...inset, paddingTop: flat ? u(40) : 0 }}>
                <Line u={u} w={phone ? 210 : 330} h={phone ? 24 : 30} strong />
                <Line u={u} w={phone ? 280 : 470} h={11} />
            </span>
            <Block u={u} h={phone ? 190 : 300} flat={flat}>
                <span className="bg-primary" style={{ width: u(112), height: u(36), borderRadius: u(9) }} />
            </Block>
            <span className="grid shrink-0 grid-cols-3" style={{ gap: u(phone ? 10 : 20) }}>
                {[0, 1, 2].map((index) => (
                    <Block key={index} u={u} h={phone ? 90 : 170} flat={flat}>
                        <Line u={u} w="60%" h={10} />
                    </Block>
                ))}
            </span>
            <span className="flex shrink-0 flex-col" style={{ gap: u(14), ...inset }}>
                {['92%', '86%', '90%', '40%'].map((width) => (
                    <Line key={width} u={u} w={width} h={11} />
                ))}
            </span>
            <Block u={u} h={phone ? 160 : 240} flat={flat} />
        </>
    );
}

function Block({ u, h, flat, children }: { u: Scale; h: number; flat?: boolean; children?: ReactNode }) {
    return (
        <span
            className={cn('flex shrink-0 items-end border bg-card', flat && 'border-x-0')}
            style={{ height: u(h), padding: u(18), borderRadius: flat ? 0 : u(14) }}
        >
            {children}
        </span>
    );
}

function SignInCard({ u, phone }: { u: Scale; phone: boolean }) {
    return (
        <span
            className="flex flex-col border bg-card"
            style={{ width: u(phone ? 300 : 380), padding: u(28), gap: u(16), borderRadius: u(16) }}
        >
            <Line u={u} w={150} h={22} strong />
            <Line u={u} w={220} h={10} />
            {[0, 1].map((index) => (
                <span key={index} className="border border-input" style={{ height: u(40), borderRadius: u(9) }} />
            ))}
            <span className="bg-primary" style={{ height: u(40), borderRadius: u(9) }} />
        </span>
    );
}
