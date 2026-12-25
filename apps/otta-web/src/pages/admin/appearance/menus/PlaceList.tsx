import type { MenuRenderType, MenuWithItemsDto } from '@ottabase/ottamenu';
import {
    Button,
    ConfirmDialog,
    Select,
    SelectContent,
    SelectItem,
    SelectSeparator,
    SelectTrigger,
    SelectValue,
    cn,
} from '@ottabase/ui';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { MenuSlotAssignmentItem } from '../brand/brandApi';
import { MenuGlyph } from './MenuGlyph';
import { RENDER_TYPES } from './MenuPreview';
import { misfit, placesFor, type Place } from './places';

const NONE = 'none';

/** Which menu is where, and how it is drawn there. The parent holds the list and saves it whole. */
export function PlaceList({
    assignments,
    menus,
    onChange,
}: {
    assignments: MenuSlotAssignmentItem[];
    menus: MenuWithItemsDto[];
    onChange: (assignments: MenuSlotAssignmentItem[]) => void;
}) {
    const places = placesFor(assignments);
    // The names no layout draws stay out of the way until one is in use
    const quiet = places.filter((place) => !place.drawn && !assignments.some((item) => item.slotName === place.slot));
    const shown = places.filter((place) => !quiet.includes(place));
    const list = (group: Place[]) => (
        <ul className="flex flex-col divide-y border-b">
            {group.map((place) => (
                <PlaceRow
                    key={place.slot}
                    place={place}
                    here={assignments
                        .filter((item) => item.slotName === place.slot)
                        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))}
                    menus={menus}
                    onSwap={(old, next) =>
                        onChange(
                            old && next
                                ? assignments.map((item) => (item === old ? next : item))
                                : old
                                  ? assignments.filter((item) => item !== old)
                                  : [...assignments, next!],
                        )
                    }
                />
            ))}
        </ul>
    );
    return (
        <div className="flex flex-col">
            {list(shown)}
            {quiet.length > 0 && (
                <details className="group/quiet">
                    <summary className="flex h-11 cursor-pointer list-none items-center gap-1.5 self-start rounded-sm text-[0.8125rem] font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground [&::-webkit-details-marker]:hidden">
                        Places for your own code
                        <ChevronDown className="size-4 transition-transform duration-normal ease-theme group-open/quiet:rotate-180" />
                    </summary>
                    {list(quiet)}
                </details>
            )}
        </div>
    );
}

function PlaceRow({
    place,
    here,
    menus,
    onSwap,
}: {
    place: Place;
    here: MenuSlotAssignmentItem[];
    menus: MenuWithItemsDto[];
    onSwap: (old: MenuSlotAssignmentItem | null, next: MenuSlotAssignmentItem | null) => void;
}) {
    const [adding, setAdding] = useState(false);
    const [emptying, setEmptying] = useState<MenuSlotAssignmentItem | null>(null);
    const put = (old: MenuSlotAssignmentItem | null, menuId: string) => {
        setAdding(false);
        if (menuId === NONE) {
            if (old) setEmptying(old);
            return;
        }
        const menu = menus.find((item) => item.id === menuId);
        // Drawn the way the menu starts, when that suits the place; else the way the place likes best
        const own = menu?.type;
        const renderType: MenuRenderType =
            old?.renderType ?? (own && place.suits.includes(own) ? own : (place.suits[0] ?? own ?? 'sidebar'));
        const last = Math.max(-1, ...here.map((item) => item.sortOrder ?? 0));
        onSwap(old, { ...(old ?? { slotName: place.slot, sortOrder: last + 1 }), menuId, renderType });
    };
    const lines: Array<MenuSlotAssignmentItem | null> = adding || !here.length ? [...here, null] : here;

    return (
        <li className="grid items-start gap-x-8 gap-y-3 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <div className="flex min-w-0 items-start gap-4">
                <MenuGlyph
                    type={here[0]?.renderType ?? place.suits[0] ?? 'sidebar'}
                    empty={!here.length}
                    className="mt-0.5 w-20 shrink-0"
                />
                <div className="flex min-w-0 flex-col gap-0.5">
                    <h3
                        className={cn(
                            'text-[0.9375rem] font-semibold tracking-[-0.02em]',
                            !place.suits.length && 'font-mono text-sm tracking-normal',
                        )}
                    >
                        {place.name}
                    </h3>
                    <p className="text-[0.8125rem] leading-snug text-muted-foreground">{place.about}</p>
                </div>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
                {lines.map((line, index) => {
                    const note = line && misfit(place, line.renderType);
                    const gone = line && !menus.some((menu) => menu.id === line.menuId);
                    return (
                        <div key={line ? `${line.menuId}-${index}` : 'empty'} className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2">
                                <Select
                                    value={line && !gone ? line.menuId : NONE}
                                    onValueChange={(id) => put(line, id)}
                                >
                                    <SelectTrigger
                                        aria-label={`Menu in ${place.name}`}
                                        className={cn('min-w-0 flex-1', !line && 'text-muted-foreground')}
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={NONE}>{place.drawn ? 'No menu' : 'Nothing'}</SelectItem>
                                        {menus.length > 0 && <SelectSeparator />}
                                        {menus.map((menu) => (
                                            <SelectItem key={menu.id} value={menu.id}>
                                                {menu.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {line && (
                                    <Select
                                        value={line.renderType}
                                        onValueChange={(type) =>
                                            onSwap(line, { ...line, renderType: type as MenuRenderType })
                                        }
                                    >
                                        <SelectTrigger
                                            aria-label={`Drawn in ${place.name} as`}
                                            className="w-32 shrink-0"
                                        >
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {RENDER_TYPES.map((type) => (
                                                <SelectItem key={type.id} value={type.id}>
                                                    {type.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                                {line && (
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Take the menu out of ${place.name}`}
                                        onClick={() => setEmptying(line)}
                                    >
                                        <X className="draw-line" />
                                    </Button>
                                )}
                            </div>
                            {(gone || note) && (
                                <p className="text-[0.8125rem] leading-snug text-warning-text">
                                    {gone ? 'The menu that was here is deleted. Choose another.' : note}
                                </p>
                            )}
                        </div>
                    );
                })}
                {here.length > 0 && !adding && menus.length > here.length && (
                    <Button variant="ghost" size="sm" className="-ml-1 self-start" onClick={() => setAdding(true)}>
                        <Plus className="draw-line" />
                        Another one after it
                    </Button>
                )}
            </div>
            <ConfirmDialog
                open={emptying !== null}
                onOpenChange={(open) => !open && setEmptying(null)}
                title={`Take the menu out of ${place.name}?`}
                description="The menu itself stays. It happens when you save."
                primaryActionText="Take it out"
                secondaryActionText="Cancel"
                onConfirm={() => {
                    if (emptying) onSwap(emptying, null);
                    setEmptying(null);
                }}
            />
        </li>
    );
}
