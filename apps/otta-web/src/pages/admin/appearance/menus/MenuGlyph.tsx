import type { MenuRenderType } from '@ottabase/ottamenu';
import { cn } from '@ottabase/ui';

const FRAME = 'M4.5 .5h111a4 4 0 0 1 4 4v63a4 4 0 0 1-4 4H4.5a4 4 0 0 1-4-4v-63a4 4 0 0 1 4-4Z';
const HEADER = 'M.5 14.5h119';

/** Lines of text and the panel they stand on, for each way of drawing a menu, at 120 by 72. */
const DRAWN: Record<
    MenuRenderType,
    { panel?: [x: number, y: number, w: number, h: number]; frame: string; on: string; lines: string }
> = {
    navbar: {
        frame: HEADER,
        panel: [28, 17, 34, 38],
        on: 'M32 7.5h14',
        lines: 'M52 7.5h12M70 7.5h10M34 25h20M34 33h16M34 41h22M34 49h12',
    },
    mega: {
        frame: HEADER,
        panel: [14, 17, 92, 42],
        on: 'M32 7.5h14',
        lines: 'M52 7.5h12M70 7.5h10M20 26h20M20 34h16M20 42h22M50 26h20M50 34h20M50 42h12M80 26h20M80 34h14M80 42h18',
    },
    flyout: {
        frame: `${HEADER}M62 17v38`,
        panel: [28, 17, 68, 38],
        on: 'M32 7.5h14M34 33h20',
        lines: 'M52 7.5h12M70 7.5h10M34 25h16M34 41h18M68 25h20M68 33h14M68 41h18',
    },
    sidebar: { frame: 'M36.5 .5v71', on: 'M8 22h20', lines: 'M8 12h18M14 31h14M14 39h12M8 49h16M8 58h20' },
    dropdown: {
        frame: HEADER,
        panel: [72, 17, 40, 40],
        on: 'M90 7.5h20',
        lines: 'M78 26h24M78 34h20M78 42h26M78 50h16',
    },
    footer: { frame: 'M.5 52.5h119', on: 'M10 62h14', lines: 'M32 62h16M56 62h12M76 62h18' },
};

/** The words of a drawing. The hairline colour is too faint for them on a dark ground. */
const LINE = 'stroke-input dark:stroke-faint-foreground/70';

/** A way of drawing a menu, as a small drawing. `empty` when there is no menu in the place: nothing in it is lit. */
export function MenuGlyph({
    type,
    empty = false,
    className,
}: {
    type: MenuRenderType;
    empty?: boolean;
    className?: string;
}) {
    const { frame, panel, on, lines } = DRAWN[type];
    return (
        <svg
            viewBox="0 0 120 72"
            fill="none"
            strokeWidth="1"
            aria-hidden="true"
            className={cn('w-full overflow-visible', className)}
        >
            {/* One screen pixel, whatever size it is drawn at */}
            <path
                d={FRAME}
                vectorEffect="non-scaling-stroke"
                className="fill-background stroke-input dark:fill-muted"
            />
            <path d={frame} vectorEffect="non-scaling-stroke" className="stroke-input" />
            {panel && (
                <rect
                    x={panel[0]}
                    y={panel[1]}
                    width={panel[2]}
                    height={panel[3]}
                    rx="3"
                    vectorEffect="non-scaling-stroke"
                    className="fill-card stroke-input"
                />
            )}
            <path d={lines} strokeWidth="2.5" strokeLinecap="round" className={LINE} />
            <path
                d={on}
                strokeWidth="2.5"
                strokeLinecap="round"
                className={cn('draw-line', empty ? LINE : 'stroke-primary')}
            />
        </svg>
    );
}
