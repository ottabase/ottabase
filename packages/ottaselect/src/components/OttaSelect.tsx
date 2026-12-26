import {
    Button,
    cn,
    GlideMarker,
    Highlight,
    OverflowList,
    Progress,
    Spinner,
    useClickOutside,
    useDebouncedValue,
    useGlide,
} from '@ottabase/ui';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { PANEL_CLASS, useAnchoredPanel } from './anchored';
import { Chip, useChipMotion } from './chips';
import { labelKey, normalizeItem, type OttaCreateResult, type OttaSelectInputItem, type OttaSelectItem } from './items';

export type { OttaCreateResult, OttaSelectInputItem, OttaSelectItem } from './items';

/*
 * A Design System v1 field that opens a searchable menu. The trigger is the kit's select trigger (same edge, surface and
 * focus halo, through data-slot="select-trigger"); what stands in it is laid over it, so a chip's remove button and the
 * clear button are buttons of their own and not buttons inside a button. The menu wears the kit's popover: one highlight
 * that travels between the rows, a check that draws itself, "Create" last.
 *
 * Theming hooks: data-slot="otta-select", "select-trigger", "chip", "otta-select-menu", "otta-select-option" (with
 * data-state="checked" and data-glide-active) and "otta-select-create".
 */

export type OttaSelectSize = 'xs' | 'sm' | 'md' | 'lg';

// Custom renderer props passed to renderItem
export interface ItemRendererProps {
    item: OttaSelectItem;
    isSelected: boolean;
    isFocused: boolean;
}

export interface OttaSelectProps {
    // Mode configuration
    mode?: 'single' | 'multiple';
    size?: OttaSelectSize;

    // Value management - always returns with normalized id and name
    value?: OttaSelectItem | OttaSelectItem[] | null;
    onChange?: (value: OttaSelectItem | OttaSelectItem[] | null) => void;

    // Data source - accepts any object with id and name/label/title
    items?: OttaSelectInputItem[];
    fetchCollection?: (searchQuery: string) => Promise<OttaSelectInputItem[]>;

    /**
     * Lets a person add an option that is not in the list. When the search text matches no option
     * exactly, a "Create" row appears; choosing it calls this with the text. Return the new item
     * (it is selected; a promise works too) or null to refuse it. Needs `searchable`.
     */
    onCreate?: (label: string) => OttaCreateResult | Promise<OttaCreateResult>;
    /** The create row's text. Default: Create "label" */
    createLabel?: (label: string) => React.ReactNode;

    // Search configuration
    searchable?: boolean;
    searchDebounceMs?: number;
    searchPlaceholder?: string;

    // UI customization
    placeholder?: string;
    disabled?: boolean;
    clearable?: boolean;
    header?: React.ReactNode;
    footer?: React.ReactNode;

    // Custom rendering
    /**
     * Custom renderer for dropdown items.
     * Example: (props) => <div>{props.item.flag} {props.item.name}</div>
     */
    renderItem?: (props: ItemRendererProps) => React.ReactNode;

    /**
     * Custom renderer for the selected value display in the trigger button.
     * For single mode, receives the selected item. For multiple mode, receives the first item.
     * Example: (item) => <div>{item.flag} {item.name}</div>
     */
    renderValue?: (item: OttaSelectItem) => React.ReactNode;

    /**
     * Custom renderer for selected chips in multiple mode.
     * If not provided, defaults to showing item.name.
     */
    renderChip?: (item: OttaSelectItem) => React.ReactNode;

    // Styling
    className?: string;
    dropdownClassName?: string;

    // Display options
    maxDisplayItems?: number;
    emptyMessage?: string;
    loadingMessage?: string;
    errorMessage?: string;

    /**
     * Show selected items at the top of the dropdown list.
     * Useful when using pagination where selected items might not be in current page.
     * They are gathered when the menu opens and stay put while it is open, so a row never moves under the pointer.
     * Default: true
     */
    showSelectedFirst?: boolean;

    /**
     * Puts the options under headings: return the heading an item belongs to. Groups appear in the order their first
     * item does, and picked items stay in their own group.
     */
    groupBy?: (item: OttaSelectItem) => string | undefined;

    /**
     * For multiple mode: show selected items as chips instead of "N items selected".
     * Chips will overflow with "+N more" when space runs out.
     * Default: true
     */
    showChips?: boolean;

    // The field, for a label and a form
    /** Id of the trigger button, for a `<label htmlFor>`. */
    id?: string;
    'aria-label'?: string;
    'aria-labelledby'?: string;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean | 'true' | 'false';
}

// Component-local spacing unit: follows the brand's --spacing-element at half
// strength, so spacious themes add breathing room without ballooning controls.
// Type NEVER scales with spacing: fonts and icons are fixed per size variant.
// At the baseline token (0.5rem) the sizes are the kit's: 28 / 32 / 36 / 44px. sm and md are never lower than the
// kit's own fields (--control-sm, --control), which grow on a phone.
const OTTA_SELECT_BASE_VARS = '[--otta-select-space:calc(0.5rem_+_(var(--spacing-element,0.5rem)_-_0.5rem)*0.5)]';

const OTTA_SELECT_SIZE_CLASSES: Record<OttaSelectSize, string> = {
    xs: [
        // min-height = fixed content row + 2 × padding-y (keeps growth linear in padding only)
        '[--otta-select-trigger-min-height:calc(1.125rem_+_var(--otta-select-space)*1.25)]',
        '[--otta-select-trigger-padding-x:calc(var(--otta-select-space)*1)]',
        '[--otta-select-font-size:0.75rem]',
        '[--otta-select-icon-size:0.875rem]',
        '[--otta-select-radius:calc(var(--radius,0.75rem)-4px)]',
        '[--otta-select-item-padding-y:calc(var(--otta-select-space)*0.75)]',
    ].join(' '),
    sm: [
        '[--otta-select-trigger-min-height:max(var(--control-sm,0px),calc(1.25rem_+_var(--otta-select-space)*1.5))]',
        '[--otta-select-trigger-padding-x:calc(var(--otta-select-space)*1.25)]',
        '[--otta-select-font-size:0.8125rem]',
        '[--otta-select-icon-size:1rem]',
        '[--otta-select-radius:calc(var(--radius,0.75rem)-2px)]',
        '[--otta-select-item-padding-y:calc(var(--otta-select-space)*0.875)]',
    ].join(' '),
    md: [
        '[--otta-select-trigger-min-height:max(var(--control,0px),calc(1.25rem_+_var(--otta-select-space)*2))]',
        '[--otta-select-trigger-padding-x:calc(var(--otta-select-space)*1.5)]',
        '[--otta-select-font-size:0.875rem]',
        '[--otta-select-icon-size:1rem]',
        '[--otta-select-radius:calc(var(--radius,0.75rem)-2px)]',
        '[--otta-select-item-padding-y:calc(var(--otta-select-space)*1)]',
    ].join(' '),
    lg: [
        '[--otta-select-trigger-min-height:calc(1.5rem_+_var(--otta-select-space)*2.5)]',
        '[--otta-select-trigger-padding-x:calc(var(--otta-select-space)*1.75)]',
        '[--otta-select-font-size:1rem]',
        '[--otta-select-icon-size:1.125rem]',
        '[--otta-select-radius:calc(var(--radius,0.75rem)-2px)]',
        '[--otta-select-item-padding-y:calc(var(--otta-select-space)*1.25)]',
    ].join(' '),
};

const ICON = 'size-[var(--otta-select-icon-size)] shrink-0';
/** Past this many rows the browser skips the ones that are off screen (content-visibility), so a long list stays quick. */
const LONG_LIST = 60;

type ListRow =
    | { kind: 'group'; label: string }
    | { kind: 'rule' }
    | { kind: 'item'; item: OttaSelectItem; index: number };

export function OttaSelect({
    mode = 'single',
    size = 'md',
    value = null,
    onChange,
    items = [],
    fetchCollection,
    onCreate,
    createLabel,
    searchable = true,
    searchDebounceMs = 300,
    searchPlaceholder = 'Search...',
    placeholder = 'Select an option',
    disabled = false,
    clearable = true,
    header,
    footer,
    renderItem,
    renderValue,
    renderChip,
    className,
    dropdownClassName,
    maxDisplayItems = 100,
    emptyMessage = 'No options found',
    loadingMessage = 'Loading...',
    errorMessage = 'Error loading options',
    showSelectedFirst = true,
    groupBy,
    showChips = true,
    id,
    'aria-invalid': ariaInvalid,
    'aria-describedby': describedBy,
    ...ariaProps
}: OttaSelectProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const debouncedSearchQuery = useDebouncedValue(searchQuery, searchDebounceMs);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fetchedItems, setFetchedItems] = useState<OttaSelectItem[]>([]);
    const [focusedIndex, setFocusedIndex] = useState(-1);
    const [isCreating, setIsCreating] = useState(false);
    // What was picked when the menu opened: it leads the list, and the list keeps that order until the menu closes
    const [pinned, setPinned] = useState<OttaSelectItem[]>([]);

    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const listId = useId();
    const optionId = (index: number) => `${listId}-${index}`;
    const invalid = ariaInvalid === true || ariaInvalid === 'true';

    // Normalize static items
    const normalizedStaticItems = useMemo(() => {
        return items.map(normalizeItem);
    }, [items]);

    // Fetch collection when search query changes
    useEffect(() => {
        if (!fetchCollection || !isOpen) return;
        // Only the newest question may answer: a slow first request must not overwrite a later search
        let live = true;

        const fetchData = async () => {
            setIsLoading(true);
            setError(null);

            try {
                const results = await fetchCollection(debouncedSearchQuery);
                // Normalize fetched items
                if (live) setFetchedItems(results.map(normalizeItem));
            } catch (err) {
                if (!live) return;
                setError(err instanceof Error ? err.message : errorMessage);
                setFetchedItems([]);
            } finally {
                if (live) setIsLoading(false);
            }
        };

        void fetchData();
        return () => {
            live = false;
        };
    }, [debouncedSearchQuery, fetchCollection, isOpen, errorMessage]);

    // Get normalized selected items
    const selectedItems = useMemo(() => {
        if (!value) return [];
        return Array.isArray(value) ? value : [value];
    }, [value]);

    // Create a set of selected IDs for fast lookup
    const selectedIds = useMemo(() => {
        return new Set(selectedItems.map((item) => item.id));
    }, [selectedItems]);

    // Every option, in the order it is shown. Picked items are ALWAYS among them, even when the current
    // API response does not have them (the pagination case).
    const allItems = useMemo(() => {
        const source = fetchCollection ? fetchedItems : normalizedStaticItems;
        const byId = new Map<string, OttaSelectItem>();
        const lead = showSelectedFirst && !groupBy;
        if (lead) pinned.forEach((item) => byId.set(item.id, item));
        source.forEach((item) => {
            if (!byId.has(item.id)) byId.set(item.id, item);
        });
        [...pinned, ...selectedItems].forEach((item) => {
            if (!byId.has(item.id)) byId.set(item.id, item);
        });

        const list = Array.from(byId.values());
        if (!groupBy) return list;
        const groups = new Map<string, OttaSelectItem[]>();
        for (const item of list) {
            const key = groupBy(item) ?? '';
            groups.set(key, [...(groups.get(key) ?? []), item]);
        }
        return [...groups.values()].flat();
    }, [normalizedStaticItems, fetchedItems, pinned, selectedItems, fetchCollection, showSelectedFirst, groupBy]);

    // Filter items based on search query (client-side filtering for static items)
    const matchingItems = useMemo(() => {
        if (!searchQuery || fetchCollection) return allItems;
        // The best match comes first, because Enter takes the first: the whole name, its start, the start of a word,
        // then anywhere. Under headings, the group with the best match leads.
        const query = searchQuery.toLowerCase();
        const rank = (item: OttaSelectItem) => {
            const name = item.name.toLowerCase();
            const at = name.indexOf(query);
            if (at < 0) return -1;
            return name === query.trim() ? 0 : at === 0 ? 1 : /[\s\-/,(]/.test(name[at - 1]) ? 2 : 3;
        };
        const found = allItems.map((item) => ({ item, rank: rank(item) })).filter((match) => match.rank >= 0);
        const lead = new Map<string, number>();
        if (groupBy) {
            for (const match of found) {
                const group = groupBy(match.item) ?? '';
                lead.set(group, Math.min(lead.get(group) ?? 9, match.rank));
            }
        }
        const groupRank = (item: OttaSelectItem) => (groupBy ? (lead.get(groupBy(item) ?? '') ?? 9) : 0);
        const order = groupBy ? [...lead.keys()] : [];
        const groupAt = (item: OttaSelectItem) => (groupBy ? order.indexOf(groupBy(item) ?? '') : 0);
        return found
            .sort(
                (a, b) => groupRank(a.item) - groupRank(b.item) || groupAt(a.item) - groupAt(b.item) || a.rank - b.rank,
            )
            .map((match) => match.item);
    }, [allItems, searchQuery, fetchCollection, groupBy]);
    const filteredItems = useMemo(() => matchingItems.slice(0, maxDisplayItems), [matchingItems, maxDisplayItems]);

    const rows = useMemo<ListRow[]>(() => {
        const list: ListRow[] = [];
        const pinnedIds = new Set(showSelectedFirst && !groupBy && !searchQuery ? pinned.map((item) => item.id) : []);
        let group: string | undefined;
        filteredItems.forEach((item, index) => {
            const label = groupBy?.(item);
            if (label && label !== group) list.push({ kind: 'group', label });
            group = label;
            // A hairline where what was picked ends and the rest begins
            if (index > 0 && !pinnedIds.has(item.id) && pinnedIds.has(filteredItems[index - 1].id)) {
                list.push({ kind: 'rule' });
            }
            list.push({ kind: 'item', item, index });
        });
        return list;
    }, [filteredItems, groupBy, pinned, showSelectedFirst, searchQuery]);

    // The "Create" row: offered when the search text names no option exactly
    const createQuery = searchQuery.trim();
    const canCreate =
        !!onCreate &&
        searchable &&
        createQuery.length > 0 &&
        !allItems.some((item) => labelKey(item.name) === labelKey(createQuery));
    // Keyboard focus runs over the options, then the create row
    const optionCount = filteredItems.length + (canCreate ? 1 : 0);

    const openMenu = useCallback(() => {
        if (disabled) return;
        setPinned(selectedItems);
        setIsOpen(true);
    }, [disabled, selectedItems]);

    const closeMenu = useCallback((returnFocus = false) => {
        setIsOpen(false);
        setSearchQuery('');
        if (returnFocus) triggerRef.current?.focus();
    }, []);

    const { leaving } = useChipMotion(containerRef, `${showChips}|${selectedItems.map((item) => item.id).join('|')}`);

    const deselect = useCallback(
        (item: OttaSelectItem) => {
            if (!onChange) return;
            const newValue = selectedItems.filter((selected) => selected.id !== item.id);
            onChange(newValue.length > 0 ? newValue : null);
        },
        [onChange, selectedItems],
    );

    // Handle item selection
    const handleSelect = useCallback(
        (item: OttaSelectItem) => {
            if (!onChange) return;

            if (mode === 'single') {
                onChange(item);
                closeMenu(true);
            } else if (selectedIds.has(item.id)) {
                deselect(item);
            } else {
                onChange([...selectedItems, item]);
            }
        },
        [mode, onChange, selectedItems, selectedIds, deselect, closeMenu],
    );

    // Handle creating an option from the search text
    const handleCreate = useCallback(async () => {
        if (!onCreate || isCreating || !createQuery) return;
        setIsCreating(true);
        try {
            const created = await onCreate(createQuery);
            if (created) {
                handleSelect(normalizeItem(created));
                setSearchQuery('');
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : errorMessage);
        } finally {
            setIsCreating(false);
        }
    }, [onCreate, isCreating, createQuery, handleSelect, errorMessage]);

    // Handle keyboard navigation
    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            // The clear button is a button of its own: Enter and Space there clear, and nothing else
            if ((e.target as HTMLElement).closest('[data-slot="otta-select-clear"]')) return;
            if (!isOpen) {
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    openMenu();
                }
                return;
            }

            switch (e.key) {
                case 'ArrowDown':
                    e.preventDefault();
                    setFocusedIndex((prev) => Math.min(optionCount - 1, prev + 1));
                    break;
                case 'ArrowUp':
                    e.preventDefault();
                    setFocusedIndex((prev) => Math.max(0, prev - 1));
                    break;
                case 'Enter':
                    e.preventDefault();
                    if (focusedIndex >= 0 && focusedIndex < filteredItems.length) {
                        handleSelect(filteredItems[focusedIndex]);
                    } else if (canCreate && (focusedIndex === filteredItems.length || filteredItems.length === 0)) {
                        // The create row, or Enter on a search that matches nothing
                        void handleCreate();
                    }
                    break;
                case 'Escape':
                    // Only the menu closes: a dialog around it has its own Escape
                    e.preventDefault();
                    e.stopPropagation();
                    closeMenu(true);
                    break;
                case 'Tab':
                    closeMenu();
                    break;
            }
        },
        [isOpen, openMenu, closeMenu, filteredItems, focusedIndex, handleSelect, optionCount, canCreate, handleCreate],
    );

    // Close dropdown when clicking outside (listening only while open)
    useClickOutside(containerRef, () => closeMenu(), isOpen);

    // With text typed the best match is armed, so Enter means what was typed; opening starts at what is picked.
    // Ticking a row changes neither, so the highlight stays where the person is.
    useEffect(() => {
        if (!isOpen) return;
        setFocusedIndex(searchQuery.trim() ? 0 : filteredItems.findIndex((item) => selectedIds.has(item.id)));
        // eslint-disable-next-line react-hooks/exhaustive-deps -- a new list or a new search, not a new selection
    }, [isOpen, searchQuery, fetchedItems]);

    const valueText =
        selectedItems.length === 0
            ? placeholder
            : mode === 'single'
              ? selectedItems[0].name
              : selectedItems.map((item) => item.name).join(', ');

    // Get display text/content
    const displayContent = useMemo(() => {
        if (selectedItems.length === 0) return <span className="truncate text-faint-foreground">{placeholder}</span>;
        if (mode === 'multiple' && showChips) {
            // As many chips as fit on the line (measured, real widths), then "+N more"; at least one shows
            return (
                <OverflowList
                    items={selectedItems}
                    minVisible={1}
                    className="flex-1 gap-1"
                    renderItem={(item) => (
                        <Chip
                            id={item.id}
                            label={item.name}
                            onRemove={
                                disabled || !onChange
                                    ? undefined
                                    : () => {
                                          leaving(item.id);
                                          deselect(item);
                                      }
                            }
                        >
                            {renderChip ? renderChip(item) : item.name}
                        </Chip>
                    )}
                    renderOverflow={(hidden) => (
                        <span className="whitespace-nowrap px-1 text-xs text-muted-foreground">
                            +{hidden.length} more
                        </span>
                    )}
                />
            );
        }
        if (selectedItems.length === 1) {
            return (
                <span className="min-w-0 truncate">
                    {renderValue ? renderValue(selectedItems[0]) : selectedItems[0].name}
                </span>
            );
        }
        return <span className="truncate">{selectedItems.length} items selected</span>;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `leaving` only reads refs
    }, [mode, selectedItems, placeholder, renderValue, renderChip, showChips, onChange, deselect, disabled]);

    const hasValue = selectedItems.length > 0;
    const hasChips = mode === 'multiple' && showChips && hasValue;
    const canClear = clearable && hasValue && !disabled;

    return (
        <div
            ref={containerRef}
            data-slot="otta-select"
            data-size={size}
            data-state={isOpen ? 'open' : 'closed'}
            className={cn('relative w-full', OTTA_SELECT_BASE_VARS, OTTA_SELECT_SIZE_CLASSES[size], className)}
            onKeyDown={handleKeyDown}
        >
            <div
                className={cn(
                    'group/select relative flex min-h-[var(--otta-select-trigger-min-height)] items-center gap-1 pr-[calc(var(--otta-select-trigger-padding-x)-0.25rem)] text-[length:var(--otta-select-font-size)]',
                    // Chips sit as close to the edge as they do to each other
                    hasChips ? 'pl-1.5' : 'pl-[var(--otta-select-trigger-padding-x)]',
                    disabled ? 'cursor-not-allowed text-faint-foreground' : 'text-foreground',
                )}
            >
                {/* The field itself. What it holds lies on top and lets presses through to it. */}
                <button
                    ref={triggerRef}
                    id={id}
                    type="button"
                    data-slot="select-trigger"
                    data-state={isOpen ? 'open' : 'closed'}
                    disabled={disabled}
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? listId : undefined}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    {...ariaProps}
                    onClick={() => (isOpen ? closeMenu() : openMenu())}
                    className={cn(
                        'absolute inset-0 rounded-[var(--otta-select-radius)] border border-input bg-card shadow-xs transition duration-fast ease-theme disabled:cursor-not-allowed disabled:bg-muted aria-[invalid=true]:border-destructive',
                        !disabled &&
                            'group-hover/select:border-faint-foreground data-[state=open]:border-faint-foreground',
                    )}
                >
                    <span className="sr-only">{valueText}</span>
                </button>
                <div
                    aria-hidden={hasChips ? undefined : true}
                    // Contained: a long row of chips takes the width there is and never asks a grid for more
                    className="pointer-events-none relative flex min-w-0 flex-1 items-center [contain:inline-size]"
                >
                    {displayContent}
                </div>
                {canClear && (
                    <Button
                        type="button"
                        variant="ghost"
                        data-slot="otta-select-clear"
                        aria-label="Clear selection"
                        title="Clear selection"
                        className="relative size-6 rounded-sm p-0 text-muted-foreground"
                        onClick={() => {
                            selectedItems.forEach((item) => leaving(item.id));
                            onChange?.(null);
                            setSearchQuery('');
                        }}
                    >
                        <X className="size-3.5" />
                    </Button>
                )}
                <ChevronDown
                    aria-hidden="true"
                    className={cn(
                        ICON,
                        'pointer-events-none relative text-muted-foreground transition-transform duration-normal ease-theme',
                        isOpen && 'rotate-180',
                    )}
                />
            </div>

            {isOpen && (
                <Menu anchorRef={containerRef} panelRef={dropdownRef} className={dropdownClassName}>
                    {header && <div className="border-b px-3 py-2">{header}</div>}

                    {searchable && (
                        <div className="relative flex shrink-0 items-center gap-2.5 border-b px-3">
                            <Search aria-hidden="true" className={cn(ICON, 'text-muted-foreground')} />
                            <input
                                ref={searchInputRef}
                                // The search field is the menu's, so it takes the caret as the menu opens
                                autoFocus
                                type="text"
                                role="combobox"
                                aria-expanded="true"
                                aria-controls={listId}
                                aria-activedescendant={focusedIndex >= 0 ? optionId(focusedIndex) : undefined}
                                aria-label={searchPlaceholder.replace(/(\.\.\.|…)$/, '')}
                                autoComplete="off"
                                spellCheck={false}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={searchPlaceholder}
                                className="h-10 min-w-0 flex-1 bg-transparent text-[length:var(--otta-select-font-size)] text-foreground outline-hidden placeholder:text-faint-foreground"
                            />
                            {/* Asking again with rows on screen: they stay, and the line runs under the search */}
                            {isLoading && filteredItems.length > 0 && (
                                <Progress
                                    value={null}
                                    aria-hidden="true"
                                    className="absolute inset-x-0 -bottom-px h-0.5 rounded-none bg-transparent"
                                />
                            )}
                        </div>
                    )}

                    <OptionList
                        id={listId}
                        multiple={mode === 'multiple'}
                        activeIndex={focusedIndex}
                        gliding={rows.length <= LONG_LIST}
                    >
                        {isLoading && filteredItems.length === 0 ? (
                            <ListNote>
                                <Spinner role={undefined} aria-label={undefined} aria-hidden="true" />
                                {loadingMessage}
                            </ListNote>
                        ) : error ? (
                            <ListNote className="text-destructive-text">{error}</ListNote>
                        ) : filteredItems.length === 0 && !canCreate ? (
                            <ListNote>{emptyMessage}</ListNote>
                        ) : (
                            rows.map((row, at) => {
                                if (row.kind === 'rule') {
                                    return <div key="rule" role="presentation" className="-mx-1 my-1 h-px bg-border" />;
                                }
                                if (row.kind === 'group') {
                                    return (
                                        <div
                                            key={`group-${row.label}`}
                                            role="presentation"
                                            className={cn(
                                                'px-2.5 pb-1 text-xs font-medium text-muted-foreground',
                                                at === 0 ? 'pt-1.5' : 'pt-3',
                                            )}
                                        >
                                            {row.label}
                                        </div>
                                    );
                                }
                                const { item, index } = row;
                                const isSelected = selectedIds.has(item.id);
                                const isFocused = index === focusedIndex;
                                return (
                                    <button
                                        key={item.id || `item-${index}`}
                                        id={optionId(index)}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        tabIndex={-1}
                                        data-index={index}
                                        data-slot="otta-select-option"
                                        data-state={isSelected ? 'checked' : 'unchecked'}
                                        data-glide-item=""
                                        data-glide-active={isFocused}
                                        // Keep the caret in the search field while a row is pressed
                                        onMouseDown={(e) => e.preventDefault()}
                                        onMouseMove={() => !isFocused && setFocusedIndex(index)}
                                        onClick={() => handleSelect(item)}
                                        className={cn(
                                            OPTION_CLASS,
                                            'pl-8',
                                            isSelected && 'font-medium',
                                            rows.length > LONG_LIST &&
                                                'data-[glide-active=true]:bg-muted [contain-intrinsic-size:auto_2.25rem] [content-visibility:auto]',
                                        )}
                                    >
                                        <span className="absolute left-2 grid size-4 place-items-center">
                                            {isSelected && (
                                                <Check aria-hidden="true" className="draw-in size-4 text-primary" />
                                            )}
                                        </span>
                                        {renderItem ? (
                                            renderItem({ item, isSelected, isFocused })
                                        ) : (
                                            // The search text picked out in each row, so a person sees why it matched
                                            <Highlight
                                                highlight={searchQuery}
                                                highlightClassName="bg-transparent font-semibold text-foreground"
                                                className="min-w-0 flex-1 truncate"
                                            >
                                                {item.name}
                                            </Highlight>
                                        )}
                                    </button>
                                );
                            })
                        )}
                        {canCreate && !(isLoading && filteredItems.length === 0) && (
                            <>
                                {filteredItems.length > 0 && (
                                    <div role="presentation" className="-mx-1 my-1 h-px bg-border" />
                                )}
                                <button
                                    id={optionId(filteredItems.length)}
                                    type="button"
                                    role="option"
                                    aria-selected={false}
                                    tabIndex={-1}
                                    data-index={filteredItems.length}
                                    data-slot="otta-select-create"
                                    data-glide-item=""
                                    data-glide-active={
                                        focusedIndex === filteredItems.length || filteredItems.length === 0
                                    }
                                    disabled={isCreating}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onMouseMove={() =>
                                        focusedIndex !== filteredItems.length && setFocusedIndex(filteredItems.length)
                                    }
                                    onClick={() => void handleCreate()}
                                    className={cn(OPTION_CLASS, 'pl-8 text-muted-foreground')}
                                >
                                    <span className="absolute left-2 grid size-4 place-items-center">
                                        {isCreating ? (
                                            <Spinner role={undefined} aria-label={undefined} aria-hidden="true" />
                                        ) : (
                                            <Plus aria-hidden="true" className="draw-line size-4" />
                                        )}
                                    </span>
                                    <span className="truncate">
                                        {createLabel ? (
                                            createLabel(createQuery)
                                        ) : (
                                            <>
                                                Create{' '}
                                                <span className="font-medium text-foreground">
                                                    &ldquo;{createQuery}&rdquo;
                                                </span>
                                            </>
                                        )}
                                    </span>
                                </button>
                            </>
                        )}
                    </OptionList>

                    {matchingItems.length > filteredItems.length && (
                        <p className="shrink-0 border-t px-3 py-2 text-xs text-muted-foreground">
                            Showing {filteredItems.length} of {matchingItems.length}. Keep typing to narrow it down.
                        </p>
                    )}
                    {footer && <div className="shrink-0 border-t px-3 py-2">{footer}</div>}
                </Menu>
            )}
        </div>
    );
}

const OPTION_CLASS =
    'relative flex w-full cursor-pointer select-none items-center gap-2 rounded-sm py-[var(--otta-select-item-padding-y)] pr-2.5 text-left text-[length:var(--otta-select-font-size)] text-popover-foreground outline-hidden disabled:cursor-default';

function ListNote({ className, children }: { className?: string; children: React.ReactNode }) {
    return (
        <div
            role="status"
            className={cn(
                'flex items-center justify-center gap-2 px-3 py-6 text-center text-[length:var(--otta-select-font-size)] text-muted-foreground',
                className,
            )}
        >
            {children}
        </div>
    );
}

function Menu({
    anchorRef,
    panelRef,
    className,
    children,
}: {
    anchorRef: React.RefObject<HTMLDivElement | null>;
    panelRef: React.RefObject<HTMLDivElement | null>;
    className?: string;
    children: React.ReactNode;
}) {
    useAnchoredPanel(anchorRef, panelRef, true);
    return (
        <div ref={panelRef} data-slot="otta-select-menu" className={cn(PANEL_CLASS, className)}>
            {children}
        </div>
    );
}

/** The rows and the one highlight behind them, which travels to the active row. */
function OptionList({
    id,
    multiple,
    activeIndex,
    gliding,
    children,
}: {
    id: string;
    multiple: boolean;
    activeIndex: number;
    /** Off in a long list: rows out of sight have an estimated height, so a marker placed once would drift. */
    gliding: boolean;
    children: React.ReactNode;
}) {
    const ref = useGlide<HTMLDivElement>({ hover: false });
    const arrived = useRef(false);
    useEffect(() => {
        if (activeIndex < 0) return;
        // Opening shows what is picked with its neighbours; after that the list moves as little as it can
        const block = arrived.current ? 'nearest' : 'center';
        arrived.current = true;
        ref.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView?.({ block });
    }, [activeIndex, ref]);
    return (
        <div
            ref={ref}
            id={id}
            role="listbox"
            aria-label="Options"
            aria-multiselectable={multiple || undefined}
            className="relative isolate min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
        >
            <GlideMarker
                hidden={!gliding}
                style={{
                    borderRadius: 'calc(var(--radius) - 4px)',
                    backgroundColor: 'hsl(var(--muted))',
                    transitionDuration: 'var(--duration-fast)',
                }}
            />
            {children}
        </div>
    );
}

export default OttaSelect;
