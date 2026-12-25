import { reasonOf, SAVE_NOTICE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { NotSaved } from '@/components/editor/NotSaved';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { useBrand } from '@ottabase/brand-engine-react';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    PageSection,
    SaveBar,
    Skeleton,
    SkeletonRows,
} from '@ottabase/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Copy, Ellipsis, Pencil, Plus, Route, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { layoutApi, type BrandKitItem, type LayoutMappingItem, type LayoutTemplateItem } from './brand/brandApi';
import { KitScope } from './brand/KitScope';
import { cssColor } from './brand/tokens';
import { FrameDrawing } from './layouts/FrameDrawing';
import { FrameSheet } from './layouts/FrameSheet';
import { AddressField, RuleList, type RuleRow } from './layouts/RuleList';
import { RuleSheet, changeTheme } from './layouts/RuleSheet';
import { BUILT_IN_FRAMES, builtIn, ownFrame, sayFrame, type Frame } from './layouts/frame';
import { explain, judge, toPath } from './layouts/routes';
import { useKitLooks } from './layouts/useKitLooks';

/** A rule with an identity of its own, so editing its address does not make it another row. */
interface Row extends LayoutMappingItem {
    key: string;
}

let keys = 0;
const newKey = () => `rule-${(keys += 1)}`;

const toPayload = (rows: LayoutMappingItem[]) =>
    rows.map(({ pathPattern, layoutTemplateId, brandKitId, priority, tokenOverridesJson }) => ({
        pathPattern,
        layoutTemplateId,
        brandKitId,
        priority: priority ?? 0,
        tokenOverridesJson: tokenOverridesJson || null,
    }));

/** What changed between the saved rules and the ones on screen, counted: "1 changed rule", "2 new". */
export function sayRuleChanges(before: LayoutMappingItem[], after: LayoutMappingItem[]): string[] {
    const plain = (rules: LayoutMappingItem[]) => toPayload(rules).map((rule) => JSON.stringify(rule));
    const [was, is] = [plain(before), plain(after)];
    const gone = was.filter((rule) => !is.includes(rule)).length;
    const come = is.filter((rule) => !was.includes(rule)).length;
    const said: string[] = [];
    const changed = Math.min(gone, come);
    const say = (count: number, what: string) =>
        count > 0 && said.push(`${count} ${what}${said.length ? '' : count === 1 ? ' rule' : ' rules'}`);
    say(changed, 'changed');
    say(come - changed, 'new');
    say(gone - changed, 'deleted');
    return said;
}

export function AdminBrandLayoutsPage() {
    const queryClient = useQueryClient();
    const { refresh } = useBrand();
    const templatesQuery = useApiQuery<LayoutTemplateItem[]>({
        entity: 'layout_templates',
        queryKey: ['list'],
        endpoint: '/api/brand/layouts',
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });
    const kitsQuery = useApiQuery<BrandKitItem[]>({
        entity: 'brand_kits',
        queryKey: ['list'],
        endpoint: '/api/brand/kits',
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });
    const rulesQuery = useApiQuery<LayoutMappingItem[]>({
        entity: 'layout_mappings',
        queryKey: ['list'],
        endpoint: '/api/brand/mappings',
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });
    const queries = [templatesQuery, kitsQuery, rulesQuery];
    const kits = useMemo(() => kitsQuery.data ?? [], [kitsQuery.data]);
    const { scheme, looks } = useKitLooks(kits);

    const frames = useMemo<Frame[]>(
        () => [...(templatesQuery.data ?? []).map(ownFrame), ...BUILT_IN_FRAMES],
        [templatesQuery.data],
    );
    const own = frames.filter((frame) => frame.own);

    // The rules as they were saved, and as they are on screen
    const [saved, setSaved] = useState<Row[]>([]);
    const [rows, setRows] = useState<Row[]>([]);
    const words = sayRuleChanges(saved, rows);
    const dirty = words.length > 0;
    const dirtyRef = useRef(dirty);
    dirtyRef.current = dirty;
    useEffect(() => {
        if (!rulesQuery.data || !kitsQuery.data || dirtyRef.current) return;
        const seeded = rulesQuery.data.map((rule) => ({
            ...rule,
            brandKitId: rule.brandKitId || kitsQuery.data![0]?.id || '',
            key: newKey(),
        }));
        setSaved(seeded);
        setRows(seeded);
    }, [rulesQuery.data, kitsQuery.data]);
    const { blocker } = useEditorLeaveGuard(dirty);

    const [address, setAddress] = useState('/admin/appearance/layouts');
    const [openRule, setOpenRule] = useState<string | 'new' | null>(null);
    const [openFrame, setOpenFrame] = useState<{ frame: Frame; isNew: boolean } | null>(null);
    const [removing, setRemoving] = useState<Frame | null>(null);

    const saveRules = useMutation({
        meta: { entity: 'layout_mappings' },
        mutationFn: (next: Row[]) => layoutApi.putMappings({ mappings: toPayload(next) }),
        onSuccess: (_result, next) => {
            toast.success('Rules saved', {
                ...SAVE_NOTICE,
                description: 'Every page follows them from its next load.',
            });
            setSaved(next);
            void queryClient.invalidateQueries({ queryKey: ['layout_mappings'] });
            void refresh();
        },
        onError: (error) =>
            toast.error('The rules were not saved', {
                ...SAVE_NOTICE,
                description: reasonOf(error, 'The old ones still apply.'),
            }),
    });
    const afterFrame = () => {
        void queryClient.invalidateQueries({ queryKey: ['layout_templates'] });
        void refresh();
    };
    const saveFrame = useMutation({
        // The sheet stays open and says why
        meta: { entity: 'layout_templates', errorPresentation: 'inline' },
        mutationFn: (body: { id?: string; name: string; componentKey: string; config: object }) =>
            layoutApi.putTemplate(body),
        onSuccess: (_result, body) => {
            toast.success(body.id ? 'Frame saved' : 'Frame created');
            afterFrame();
            setOpenFrame(null);
        },
    });
    const deleteFrame = useMutation({
        meta: { entity: 'layout_templates' },
        mutationFn: (id: string) => layoutApi.deleteTemplate(id),
        onSuccess: () => {
            toast.success('Frame deleted');
            afterFrame();
        },
        // A failure, the server's "in use" answer included, is said by the global api error handler
    });

    if (queries.some((query) => query.isLoading)) return <LayoutsSkeleton />;
    if (queries.some((query) => query.error && !query.data)) {
        // Saving replaces every rule, so nothing can be edited until all of them are here
        return (
            <div className="flex flex-col gap-8">
                <Head />
                <ApiErrorDisplay
                    what="The rules"
                    error={queries.find((query) => query.error)?.error}
                    onRetry={() => queries.forEach((query) => void query.refetch())}
                />
            </div>
        );
    }

    const path = toPath(address);
    const winner = judge(path, rows).winners[0];
    const fallbackKit = kits.find((kit) => kit.isDefault) ?? kits[0];
    const frameOf = (id: string | undefined) => frames.find((frame) => frame.id === id);
    const shownFrame = (winner && frameOf(winner.layoutTemplateId)) ?? builtIn('homepage')!;
    const shownKit = kits.find((kit) => kit.id === winner?.brandKitId) ?? fallbackKit;
    const changes = parse(winner?.tokenOverridesJson);
    const base = shownKit && looks.get(shownKit.id);

    const list: RuleRow<Row>[] = rows.map((rule) => {
        const frame = frameOf(rule.layoutTemplateId);
        const kit = kits.find((item) => item.id === rule.brandKitId);
        const twin = rows.some(
            (other) =>
                other !== rule &&
                other.pathPattern === rule.pathPattern &&
                (other.priority ?? 0) === (rule.priority ?? 0),
        );
        return {
            rule,
            key: rule.key,
            frame: frame?.name ?? 'Home page',
            kit: (kit ?? fallbackKit)?.name,
            swatch: cssColor(looks.get((kit ?? fallbackKit)?.id ?? '')?.colors.primary),
            changed: Boolean(parse(rule.tokenOverridesJson)),
            problem: !rule.pathPattern.startsWith('/')
                ? 'It does not start with a slash, so it matches no page.'
                : !frame
                  ? 'Its frame was deleted, so it gets the home page frame.'
                  : !kit
                    ? 'Its kit was deleted, so the default paints it.'
                    : twin
                      ? 'Another rule has the same address and priority.'
                      : undefined,
        };
    });
    const editing = openRule && openRule !== 'new' ? rows.find((row) => row.key === openRule) : undefined;

    return (
        <div className="flex flex-col gap-8">
            <Head />

            {kits.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <Route />
                    </EmptyIcon>
                    <EmptyTitle>Make a brand kit first</EmptyTitle>
                    <EmptyDescription>A rule gives pages a frame and a kit, and there is no kit yet.</EmptyDescription>
                    <EmptyContent>
                        <Button asChild>
                            <Link to="/admin/appearance/brand-kits/new">
                                <Plus className="draw-line" />
                                New kit
                            </Link>
                        </Button>
                    </EmptyContent>
                </Empty>
            ) : (
                <>
                    <section
                        aria-label="Try an address"
                        className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
                    >
                        <div className="flex flex-col gap-5 lg:pt-1">
                            <AddressField label="Try an address" value={address} onChange={setAddress} rules={rows} />
                            <p
                                className="max-w-[52ch] text-sm leading-relaxed text-subtle-foreground"
                                aria-live="polite"
                            >
                                {explain(path, rows)}
                            </p>
                        </div>
                        <figure className="flex flex-col gap-3">
                            {base && (
                                <KitScope theme={changeTheme(base, changes)} scheme={scheme} className="rounded-xl">
                                    <FrameDrawing config={shownFrame.config} scrolls className="rounded-xl" />
                                </KitScope>
                            )}
                            <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                                <span className="font-medium">
                                    {shownFrame.name}, in {shownKit?.name}
                                </span>
                                <span className="text-muted-foreground">{sayFrame(shownFrame.config)}</span>
                            </figcaption>
                        </figure>
                    </section>

                    <PageSection
                        title="Rules"
                        description="Tried from the highest priority down. The first one that matches an address decides."
                        actions={
                            rows.length > 0 && (
                                <Button onClick={() => setOpenRule('new')} disabled={kits.length === 0}>
                                    <Plus className="draw-line" />
                                    New rule
                                </Button>
                            )
                        }
                    >
                        {rows.length === 0 ? (
                            <Empty>
                                <EmptyIcon>
                                    <Route />
                                </EmptyIcon>
                                <EmptyTitle>No rule yet</EmptyTitle>
                                <EmptyDescription>
                                    Start with /** so every page has a frame, then add the pages that differ.
                                </EmptyDescription>
                                <EmptyContent>
                                    <Button onClick={() => setOpenRule('new')} disabled={kits.length === 0}>
                                        <Plus className="draw-line" />
                                        New rule
                                    </Button>
                                </EmptyContent>
                            </Empty>
                        ) : (
                            <RuleList rows={list} address={address} onOpen={setOpenRule} />
                        )}
                    </PageSection>
                </>
            )}

            <PageSection
                title="Frames"
                description="What stands around a page. Admin, demos and account add their own list of pages inside it."
                actions={
                    <Button
                        variant="outline"
                        onClick={() => setOpenFrame({ frame: builtIn('app-shell')!, isNew: true })}
                    >
                        <Plus className="draw-line" />
                        New frame
                    </Button>
                }
            >
                <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-8 lg:grid-cols-3">
                    {frames.map((frame) => (
                        <FrameCard
                            key={frame.id}
                            frame={frame}
                            used={rows.filter((row) => row.layoutTemplateId === frame.id).map((row) => row.pathPattern)}
                            locked={saved.some((row) => row.layoutTemplateId === frame.id)}
                            onOpen={() => setOpenFrame({ frame, isNew: !frame.own })}
                            onCopy={() => setOpenFrame({ frame, isNew: true })}
                            onDelete={() => setRemoving(frame)}
                        />
                    ))}
                </ul>
            </PageSection>

            <SaveBar
                show={dirty}
                onDiscard={() => setRows(saved)}
                onSave={() => saveRules.mutate(rows)}
                saving={saveRules.isPending}
            >
                <NotSaved changes={words} />
            </SaveBar>

            {(editing || openRule === 'new') && (
                <RuleSheet
                    key={openRule}
                    isNew={!editing}
                    rule={
                        editing ?? {
                            pathPattern: '',
                            layoutTemplateId: 'app-shell',
                            brandKitId: fallbackKit?.id ?? '',
                            priority: 10,
                            tokenOverridesJson: null,
                        }
                    }
                    frames={frames}
                    kits={kits}
                    looks={looks}
                    scheme={scheme}
                    onClose={() => setOpenRule(null)}
                    onKeep={(rule) => {
                        setRows((now) =>
                            editing
                                ? now.map((row) => (row.key === editing.key ? { ...rule, key: row.key } : row))
                                : [...now, { ...rule, key: newKey() }],
                        );
                        setOpenRule(null);
                    }}
                    onRemove={() => {
                        setRows((now) => now.filter((row) => row.key !== editing?.key));
                        setOpenRule(null);
                    }}
                />
            )}
            {openFrame && (
                <FrameSheet
                    key={`${openFrame.frame.id}-${openFrame.isNew}`}
                    frame={openFrame.frame}
                    isNew={openFrame.isNew}
                    taken={own
                        .filter((frame) => openFrame.isNew || frame.id !== openFrame.frame.id)
                        .map((frame) => frame.name.toLowerCase())}
                    saving={saveFrame.isPending}
                    problem={saveFrame.error && reasonOf(saveFrame.error)}
                    onClose={() => setOpenFrame(null)}
                    onSave={(name, config) =>
                        saveFrame.mutate({
                            ...(openFrame.isNew ? {} : { id: openFrame.frame.id }),
                            name,
                            componentKey: openFrame.frame.base,
                            config,
                        })
                    }
                />
            )}
            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Delete ${removing?.name ?? 'this frame'}?`}
                description="The frame is gone for good. No rule uses it, so no page changes."
                tone="destructive"
                primaryActionText="Delete"
                secondaryActionText="Cancel"
                onConfirm={() => {
                    if (removing) deleteFrame.mutate(removing.id);
                    setRemoving(null);
                }}
            />
            <UnsavedChangesDialog blocker={blocker} />
        </div>
    );
}

function parse(json: string | null | undefined): Record<string, unknown> | null {
    if (!json) return null;
    try {
        const value = JSON.parse(json) as Record<string, unknown> | null;
        return value && typeof value === 'object' && Object.keys(value).length ? value : null;
    } catch {
        return null;
    }
}

const Head = ({ children }: { children?: React.ReactNode }) => (
    <PageHeader
        title="Layouts"
        description="A page's address decides the frame around it and the kit that paints it."
        actions={children}
    />
);

function FrameCard({
    frame,
    used,
    locked,
    onOpen,
    onCopy,
    onDelete,
}: {
    frame: Frame;
    used: string[];
    /** A saved rule uses it, so the server would refuse to delete it. */
    locked: boolean;
    onOpen: () => void;
    onCopy: () => void;
    onDelete: () => void;
}) {
    return (
        <li className="group/card relative flex min-w-0 flex-col gap-3">
            <FrameDrawing
                config={frame.config}
                scrolls
                className="group-hover/card:border-input group-has-[button:focus-visible]/card:border-ring"
            />
            <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <h3 className="truncate text-[0.9375rem] font-semibold tracking-[-0.02em]">{frame.name}</h3>
                    <p className="text-[0.8125rem] text-muted-foreground">{sayFrame(frame.config)}</p>
                    {used.length > 0 && (
                        <p className="truncate font-mono text-xs text-subtle-foreground">
                            {used.slice(0, 2).join('  ')}
                            {used.length > 2 && ` and ${used.length - 2} more`}
                        </p>
                    )}
                </div>
                {frame.own ? (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${frame.name}`}
                                className="-mr-2 -mt-1 shrink-0"
                            >
                                <Ellipsis />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={onOpen}>
                                <Pencil />
                                Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={onCopy}>
                                <Copy />
                                Start another from it
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onClick={onDelete} disabled={locked}>
                                <Trash2 />
                                {locked ? 'In use, so it stays' : 'Delete'}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                ) : (
                    <Button
                        variant="ghost"
                        size="sm"
                        data-icon-tip=""
                        className="-mr-2 -mt-1 shrink-0 max-sm:px-2"
                        aria-label={`Start a frame from ${frame.name}`}
                        onClick={onCopy}
                    >
                        <Copy className="draw-line" />
                        <span className="max-sm:hidden">Copy</span>
                    </Button>
                )}
            </div>
        </li>
    );
}

function LayoutsSkeleton() {
    return (
        <div className="flex flex-col gap-8" aria-busy="true">
            <Head />
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                <div className="flex flex-col gap-4">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-12 rounded-md" />
                    <Skeleton className="h-3.5 w-4/5" />
                </div>
                <Skeleton className="aspect-[1440/900] rounded-xl" />
            </div>
            <SkeletonRows label="Loading rules" rows={5} lines={2} />
        </div>
    );
}
