import type { MenuItemDto } from '@ottabase/ottamenu';
import {
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    Field,
    FieldDescription,
    FieldLabel,
    Input,
    cn,
} from '@ottabase/ui';
import { fileUrl, storedFileOf } from '@ottabase/utils/media';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import {
    CornerDownRight,
    Ellipsis,
    ExternalLink,
    GripVertical,
    ImageUp,
    Lock,
    Plus,
    Settings2,
    Trash2,
    X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { menuApi } from './menuApi';
import {
    MAX_ITEMS,
    addItem,
    branchIds,
    closedBy,
    flatten,
    isNew,
    landing,
    moveTo,
    nudge,
    problemOf,
    removeItem,
    type Landing,
    type Nudge,
    type TreeRow,
} from './tree';

const INDENT = 26;
const KEYS: Record<string, Nudge> = { ArrowUp: 'up', ArrowDown: 'down', ArrowRight: 'in', ArrowLeft: 'out' };

/** Rows that changed place travel there, so the eye can follow what a key or a drop did. */
function useTravel(list: React.RefObject<HTMLElement | null>, order: string) {
    const tops = useRef(new Map<string, number>());
    useLayoutEffect(() => {
        const root = list.current;
        if (!root) return;
        const origin = root.getBoundingClientRect().top;
        const now = new Map<string, number>();
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        for (const row of root.querySelectorAll<HTMLElement>('[data-row]')) {
            const top = row.getBoundingClientRect().top - origin;
            const id = row.dataset.row!;
            const was = tops.current.get(id);
            now.set(id, top);
            if (was !== undefined && Math.abs(was - top) > 2 && !still) {
                row.animate?.([{ transform: `translateY(${was - top}px)` }, { transform: 'none' }], {
                    duration: 220,
                    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
                });
            }
        }
        tops.current = now;
    }, [list, order]);
}

/**
 * A menu written like an outline. Names and addresses are typed in place, Enter starts the next one, and the handle
 * moves an item with everything under it: by dragging, or with the arrow keys.
 */
export function MenuTree({
    menuId,
    items,
    onChange,
    full,
}: {
    menuId: string;
    items: MenuItemDto[];
    onChange: (items: MenuItemDto[]) => void;
    /** The menu holds as many items as it may. */
    full: boolean;
}) {
    const rows = flatten(items);
    const list = useRef<HTMLUListElement>(null);
    const [open, setOpen] = useState<string | null>(null);
    const [removing, setRemoving] = useState<TreeRow | null>(null);
    const [said, setSaid] = useState('');
    const [drag, setDrag] = useState<{ id: string; to: Landing; y: number; pointer: [number, number] } | null>(null);
    // Where the focus goes once the next render has put the row in its place
    const focus = useRef<{ id: string; field: 'name' | 'link' | 'handle' } | null>(null);
    useEffect(() => {
        // A menu that starts with its first blank item starts in that item
        if (rows.length === 1 && isNew(rows[0].item.id)) fieldOf(rows[0].item.id, 'name')?.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the list appears
    }, []);
    useTravel(list, rows.map((row) => `${row.item.id}:${row.depth}`).join());

    const fieldOf = (id: string, field: string) =>
        [...(list.current?.querySelectorAll<HTMLElement>(`[data-field="${field}"]`) ?? [])].find(
            (node) => node.closest<HTMLElement>('[data-row]')?.dataset.row === id,
        );
    useEffect(() => {
        if (!focus.current) return;
        const { id, field } = focus.current;
        focus.current = null;
        fieldOf(id, field)?.focus();
    });

    const change = (id: string, patch: Partial<MenuItemDto>) =>
        onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    const add = (parentId: string | null, afterId?: string) => {
        if (full) return;
        const made = addItem(items, menuId, { parentId, afterId });
        focus.current = { id: made.id, field: 'name' };
        onChange(made.items);
    };
    const remove = (row: TreeRow) => {
        const at = rows.indexOf(row);
        const before = rows[at - 1];
        if (before) focus.current = { id: before.item.id, field: 'name' };
        onChange(removeItem(items, row.item.id));
    };
    const askRemove = (row: TreeRow) => {
        // A blank that was never saved holds nothing to lose
        if (isNew(row.item.id) && !row.item.name.trim() && !row.hasChildren) remove(row);
        else setRemoving(row);
    };
    const step = (row: TreeRow, way: Nudge) => {
        const moved = nudge(items, row.item.id, way);
        if (!moved) return;
        focus.current = { id: row.item.id, field: 'handle' };
        onChange(moved);
        const after = flatten(moved);
        const now = after.find((other) => other.item.id === row.item.id)!;
        const siblings = after.filter((other) => other.parentId === now.parentId);
        const parent = after.find((other) => other.item.id === now.parentId);
        setSaid(
            `${row.item.name || 'Item'}, ${siblings.indexOf(now) + 1} of ${siblings.length} ${parent ? `under ${parent.item.name}` : 'at the top level'}`,
        );
    };

    const startDrag = (event: React.PointerEvent<HTMLButtonElement>, row: TreeRow) => {
        if (event.button !== 0) return;
        const root = list.current!;
        const handle = event.currentTarget;
        const from = { x: event.clientX, y: event.clientY };
        const branch = branchIds(items, row.item.id);
        const rest = rows.filter((other) => !branch.has(other.item.id));
        let last = { x: from.x, y: from.y };
        let to: Landing | null = null;
        let frame = 0;
        handle.setPointerCapture(event.pointerId);

        const look = () => {
            const boxes = rest.map((other) =>
                root.querySelector<HTMLElement>(`[data-row="${CSS.escape(other.item.id)}"]`)!.getBoundingClientRect(),
            );
            const origin = root.getBoundingClientRect().top;
            const gap = boxes.filter((box) => box.top + box.height / 2 < last.y).length;
            to = landing(rest, gap, row.depth + Math.round((last.x - from.x) / INDENT));
            const y = boxes.length === 0 ? 0 : gap === 0 ? boxes[0].top - origin : boxes[gap - 1].bottom - origin;
            setDrag({ id: row.item.id, to, y, pointer: [last.x, last.y] });
        };
        /** Near the edge of the window the page comes along. */
        const follow = () => {
            const speed = last.y < 110 ? last.y - 110 : last.y > innerHeight - 90 ? last.y - innerHeight + 90 : 0;
            if (to && speed) {
                window.scrollBy(0, speed / 5);
                look();
            }
            frame = requestAnimationFrame(follow);
        };
        const move = (moved: PointerEvent) => {
            last = { x: moved.clientX, y: moved.clientY };
            // A press is not a drag until it goes somewhere
            if (!to && Math.hypot(last.x - from.x, last.y - from.y) < 5) return;
            look();
        };
        const end = (finish: boolean) => {
            cancelAnimationFrame(frame);
            handle.removeEventListener('pointermove', move);
            handle.removeEventListener('pointerup', drop);
            handle.removeEventListener('pointercancel', cancel);
            window.removeEventListener('keydown', escape, true);
            setDrag(null);
            if (finish && to) onChange(moveTo(items, row.item.id, to));
        };
        const drop = () => end(true);
        const cancel = () => end(false);
        const escape = (key: KeyboardEvent) => {
            if (key.key !== 'Escape') return;
            key.stopPropagation();
            end(false);
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', drop);
        handle.addEventListener('pointercancel', cancel);
        window.addEventListener('keydown', escape, true);
        frame = requestAnimationFrame(follow);
    };

    const lifted = drag ? branchIds(items, drag.id) : null;
    const under = removing ? branchIds(items, removing.item.id).size - 1 : 0;

    return (
        <>
            <ul ref={list} className="relative flex flex-col border-b" aria-label="Items">
                {rows.map((row) => (
                    <Row
                        key={row.item.id}
                        row={row}
                        closed={closedBy(items, row.item.id)}
                        lifted={lifted?.has(row.item.id) ?? false}
                        open={open === row.item.id}
                        full={full}
                        onOpen={() => setOpen(open === row.item.id ? null : row.item.id)}
                        onChange={(patch) => change(row.item.id, patch)}
                        onAddUnder={() => add(row.item.id)}
                        onRemove={() => askRemove(row)}
                        onHandle={(event) => startDrag(event, row)}
                        onHandleKey={(event) => {
                            const way = KEYS[event.key];
                            if (!way) return;
                            event.preventDefault();
                            step(row, way);
                        }}
                        onFieldKey={(event, field) => {
                            const at = rows.indexOf(row);
                            const next =
                                event.key === 'ArrowDown'
                                    ? rows[at + 1]
                                    : event.key === 'ArrowUp'
                                      ? rows[at - 1]
                                      : null;
                            if (next) {
                                event.preventDefault();
                                fieldOf(next.item.id, field)?.focus();
                            }
                            if (event.key === 'Enter' && row.item.name.trim()) {
                                event.preventDefault();
                                add(row.parentId, row.item.id);
                            }
                            if (
                                event.key === 'Backspace' &&
                                field === 'name' &&
                                !row.item.name &&
                                isNew(row.item.id) &&
                                !row.hasChildren
                            ) {
                                event.preventDefault();
                                remove(row);
                            }
                        }}
                    />
                ))}
                {drag && (
                    <li
                        aria-hidden="true"
                        className="pointer-events-none absolute right-0 z-10 h-0.5 -translate-y-px rounded-full bg-primary transition-[left] duration-fast ease-theme before:absolute before:-left-1 before:-top-[3px] before:size-2 before:rounded-full before:border-2 before:border-primary before:bg-card"
                        style={{ top: drag.y, left: drag.to.depth * INDENT + 12 }}
                    />
                )}
            </ul>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-3">
                <Button variant="ghost" disabled={full} onClick={() => add(null)}>
                    <Plus className="draw-line" />
                    Add an item
                </Button>
                {full && (
                    <p className="text-[0.8125rem] text-muted-foreground">
                        A menu holds {MAX_ITEMS} items. Delete some and save to make room.
                    </p>
                )}
            </div>
            {drag && (
                <span
                    aria-hidden="true"
                    className="pointer-events-none fixed left-0 top-0 z-50 flex items-center gap-2 rounded-md border bg-popover px-3 py-1.5 text-sm font-medium shadow-lg"
                    style={{ transform: `translate(${drag.pointer[0] + 14}px, ${drag.pointer[1] + 10}px)` }}
                >
                    {rows.find((row) => row.item.id === drag.id)?.item.name || 'New item'}
                    {lifted && lifted.size > 1 && (
                        <span className="font-normal text-muted-foreground">and {lifted.size - 1} under it</span>
                    )}
                </span>
            )}
            <p className="sr-only" aria-live="assertive">
                {said}
            </p>
            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(next) => !next && setRemoving(null)}
                title={`Delete ${removing?.item.name || 'this item'}?`}
                description={`${under ? `The ${under === 1 ? 'item' : `${under} items`} under it ${under === 1 ? 'goes' : 'go'} too. ` : ''}It happens when you save.`}
                tone="destructive"
                primaryActionText="Delete"
                secondaryActionText="Cancel"
                onConfirm={() => {
                    if (removing) remove(removing);
                    setRemoving(null);
                }}
            />
        </>
    );
}

const BARE =
    'h-9 min-w-0 rounded-sm border-transparent bg-transparent px-2 shadow-none transition duration-fast ease-theme hover:border-input focus-visible:bg-card md:text-sm';
const TOOL =
    'text-faint-foreground hover:text-foreground focus-visible:text-foreground group-hover/row:text-muted-foreground';

function Row({
    row: { item, depth, hasChildren },
    closed,
    lifted,
    open,
    full,
    onOpen,
    onChange,
    onAddUnder,
    onRemove,
    onHandle,
    onHandleKey,
    onFieldKey,
}: {
    row: TreeRow;
    closed: MenuItemDto | null;
    lifted: boolean;
    open: boolean;
    full: boolean;
    onOpen: () => void;
    onChange: (patch: Partial<MenuItemDto>) => void;
    onAddUnder: () => void;
    onRemove: () => void;
    onHandle: (event: React.PointerEvent<HTMLButtonElement>) => void;
    onHandleKey: (event: React.KeyboardEvent) => void;
    onFieldKey: (event: React.KeyboardEvent, field: 'name' | 'link') => void;
}) {
    const name = item.name || 'New item';
    const [touched, setTouched] = useState(!isNew(item.id));
    const problem = touched ? problemOf(item, hasChildren) : null;
    const inherited = closed && closed.id !== item.id ? closed : null;
    const extras = [item.description, item.tooltip, item.image].filter(Boolean).length;
    const src = item.image ? sanitizeUrl(fileUrl(item.image, 'thumb')) : null;

    return (
        <li
            data-row={item.id}
            className={cn(
                'group/row relative border-t bg-card transition-opacity duration-fast ease-theme',
                lifted && 'opacity-40',
            )}
        >
            {/* One line for each level above, so depth is seen and not counted */}
            {Array.from({ length: depth }, (_, level) => (
                <span
                    key={level}
                    aria-hidden="true"
                    className="absolute inset-y-0 w-px bg-border"
                    style={{ left: level * INDENT + 16 }}
                />
            ))}
            <div className="flex items-center gap-1 py-1.5" style={{ paddingLeft: depth * INDENT }}>
                <button
                    type="button"
                    data-field="handle"
                    aria-label={`Move ${name}`}
                    title="Drag it, or use the arrow keys"
                    onPointerDown={onHandle}
                    onKeyDown={onHandleKey}
                    className="grid h-9 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-sm text-faint-foreground transition duration-fast ease-theme hover:text-foreground focus-visible:text-foreground active:cursor-grabbing group-hover/row:text-muted-foreground"
                >
                    <GripVertical className="size-4" />
                </button>
                {src && <img src={src} alt="" className="size-7 shrink-0 rounded-sm border object-cover" />}
                <div className="grid min-w-0 flex-1 gap-x-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                    <Input
                        data-field="name"
                        aria-label="Name"
                        aria-invalid={problem?.stops || undefined}
                        value={item.name}
                        onChange={(event) => onChange({ name: event.target.value })}
                        onBlur={() => setTouched(true)}
                        onKeyDown={(event) => onFieldKey(event, 'name')}
                        placeholder="Name"
                        className={cn(BARE, 'font-medium')}
                    />
                    <Input
                        data-field="link"
                        aria-label={`Address of ${name}`}
                        value={item.link}
                        onChange={(event) => onChange({ link: event.target.value })}
                        onKeyDown={(event) => onFieldKey(event, 'link')}
                        placeholder={hasChildren ? 'No page of its own' : '/page or https://'}
                        spellCheck={false}
                        autoCapitalize="none"
                        className={cn(
                            BARE,
                            'font-mono text-muted-foreground focus:text-foreground max-sm:h-8 md:text-[0.8125rem]',
                        )}
                    />
                </div>
                <div className="flex shrink-0 items-center max-sm:hidden">
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-pressed={item.authRequired ?? false}
                        aria-label={`Members only: ${name}`}
                        title={
                            inherited
                                ? `Members only, because ${inherited.name} is`
                                : 'Members only: visitors do not see it'
                        }
                        disabled={Boolean(inherited)}
                        onClick={() => onChange({ authRequired: !item.authRequired })}
                        className={cn(
                            TOOL,
                            (item.authRequired || inherited) &&
                                'text-accent-foreground group-hover/row:text-accent-foreground',
                            item.authRequired && 'bg-accent',
                        )}
                    >
                        <Lock className="draw-line" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-pressed={item.newTab ?? false}
                        aria-label={`Open in a new tab: ${name}`}
                        onClick={() => onChange({ newTab: !item.newTab })}
                        className={cn(
                            TOOL,
                            item.newTab && 'bg-accent text-accent-foreground group-hover/row:text-accent-foreground',
                        )}
                    >
                        <ExternalLink className="draw-line" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-expanded={open}
                        aria-label={`Picture and description: ${name}`}
                        onClick={onOpen}
                        className={cn(TOOL, (extras > 0 || open) && 'text-foreground group-hover/row:text-foreground')}
                    >
                        <Settings2 className="draw-line" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Add under ${name}`}
                        disabled={full}
                        onClick={onAddUnder}
                        className={TOOL}
                    >
                        <CornerDownRight className="draw-line" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${name}`}
                        onClick={onRemove}
                        className={cn(TOOL, 'hover:text-destructive-text')}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                </div>
                {/* On a phone the switches are in the menu, so the row says what they are set to */}
                <span className="flex shrink-0 gap-1.5 text-accent-foreground sm:hidden">
                    {closed && <Lock className="size-3.5" aria-label="Members only" />}
                    {item.newTab && <ExternalLink className="size-3.5" aria-label="Opens in a new tab" />}
                </span>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="shrink-0 sm:hidden"
                            aria-label={`Actions for ${name}`}
                        >
                            <Ellipsis />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuCheckboxItem
                            checked={item.authRequired ?? false}
                            disabled={Boolean(inherited)}
                            onCheckedChange={(authRequired) => onChange({ authRequired: Boolean(authRequired) })}
                        >
                            Members only
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem
                            checked={item.newTab ?? false}
                            onCheckedChange={(newTab) => onChange({ newTab: Boolean(newTab) })}
                        >
                            Opens in a new tab
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={onOpen}>
                            <Settings2 />
                            Picture and description
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={onAddUnder} disabled={full}>
                            <CornerDownRight />
                            Add under it
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={onRemove}>
                            <Trash2 />
                            Delete
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
            {problem && (
                <p
                    className={cn(
                        'pb-2.5 text-[0.8125rem]',
                        problem.stops ? 'text-destructive-text' : 'text-warning-text',
                    )}
                    style={{ paddingLeft: depth * INDENT + 44 }}
                >
                    {problem.text}
                </p>
            )}
            {open && <Details item={item} onChange={onChange} style={{ paddingLeft: depth * INDENT + 44 }} />}
        </li>
    );
}

function Details({
    item,
    onChange,
    style,
}: {
    item: MenuItemDto;
    onChange: (patch: Partial<MenuItemDto>) => void;
    style: React.CSSProperties;
}) {
    const [uploading, setUploading] = useState(false);
    const file = useRef<HTMLInputElement>(null);
    const src = item.image ? sanitizeUrl(fileUrl(item.image, 'thumb')) : null;

    /** Upload the image through the files service, then keep the stored file (never its URL) */
    const upload = async (picked: File) => {
        if (!picked.type.startsWith('image/')) {
            toast.error('That is not a picture', { description: 'Choose a PNG, JPEG, WebP or SVG.' });
            return;
        }
        if (picked.size > 5 * 1024 * 1024) {
            toast.error('The picture is too large', { description: 'Choose one under 5 MB.' });
            return;
        }
        setUploading(true);
        try {
            const result = await menuApi.uploadImage(picked);
            onChange({ image: storedFileOf(result.file) });
        } catch {
            toast.error('The picture did not upload', { description: 'Try again in a moment.' });
        } finally {
            setUploading(false);
        }
    };

    return (
        <div
            className="grid gap-x-6 gap-y-4 pb-5 pr-2 pt-1 duration-normal ease-theme animate-in fade-in-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
            style={style}
        >
            <Field>
                <FieldLabel htmlFor={`about-${item.id}`}>Description</FieldLabel>
                <Input
                    id={`about-${item.id}`}
                    value={item.description ?? ''}
                    onChange={(event) => onChange({ description: event.target.value })}
                    placeholder="Two days in the making"
                />
                <FieldDescription>Under the name in a mega menu, a flyout or a dropdown.</FieldDescription>
            </Field>
            <Field>
                <FieldLabel htmlFor={`hint-${item.id}`}>Hint</FieldLabel>
                <Input
                    id={`hint-${item.id}`}
                    value={item.tooltip ?? ''}
                    onChange={(event) => onChange({ tooltip: event.target.value })}
                />
                <FieldDescription>Shown when the pointer rests on it.</FieldDescription>
            </Field>
            <div className="flex flex-col gap-3">
                <span className="text-sm font-medium">Picture</span>
                <input
                    ref={file}
                    type="file"
                    accept="image/*"
                    aria-label="Choose a picture"
                    className="hidden"
                    onChange={(event) => {
                        const picked = event.target.files?.[0];
                        if (picked) void upload(picked);
                        event.target.value = '';
                    }}
                />
                <div className="flex items-center gap-2">
                    {src && <img src={src} alt="" className="size-9 rounded-md border object-cover" />}
                    <Button variant="outline" size="sm" loading={uploading} onClick={() => file.current?.click()}>
                        {!uploading && <ImageUp className="draw-line" />}
                        {src ? 'Replace' : 'Upload'}
                    </Button>
                    {src && (
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Take the picture off"
                            onClick={() => onChange({ image: null })}
                        >
                            <X />
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
