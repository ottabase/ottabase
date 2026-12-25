import { reasonOf, SAVE_NOTICE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { NotSaved } from '@/components/editor/NotSaved';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { usePageName } from '@/hooks/usePageName';
import { brandNameOf } from '@/hooks/useAppBrand';
import { UNNAMED_BRAND } from '@ottabase/brand-engine';
import { useBrand } from '@ottabase/brand-engine-react';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    PageHeader,
    SaveBar,
    Skeleton,
    Tag,
    ToggleGroup,
    ToggleGroupItem,
    useHotkeys,
    useMediaQuery,
} from '@ottabase/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { Columns2, Copy, Download, Ellipsis, Moon, Play, Sun, Trash2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { AdminBrandKitErrorBoundary } from './brand/AdminBrandKitErrorBoundary';
import { BrandPreview, type PreviewScene } from './brand/BrandPreview';
import { brandKitApi, type BrandKitItem, type LayoutMappingItem } from './brand/brandApi';
import { downloadKit } from './brand/downloadKit';
import { ArtworkPanel, logosOf, type LogoField, type Logos } from './brand/panels/ArtworkPanel';
import { BehaviourPanel } from './brand/panels/BehaviourPanel';
import { ColourPanel, ColourSummary } from './brand/panels/ColourPanel';
import { IdentityPanel } from './brand/panels/IdentityPanel';
import { MotionPanel, MotionSummary } from './brand/panels/MotionPanel';
import { PointerPanel, PointerSummary } from './brand/panels/PointerPanel';
import { PresetPanel } from './brand/panels/PresetPanel';
import { ShapePanel, ShapeSummary } from './brand/panels/ShapePanel';
import { TokensPanel } from './brand/panels/TokensPanel';
import { TypePanel, TypeSummary } from './brand/panels/TypePanel';
import { changedParts, presetName, type KitDraft, type Studio } from './brand/studio';
import {
    effectiveTokens,
    parseTokens,
    presetOf,
    stringifyTokens,
    themeOf,
    writeOver,
    type Scheme,
    type Tokens,
} from './brand/tokens';
import { sayUse, usesOf } from './brand/usage';

const EMPTY: KitDraft = {
    name: '',
    brandName: '',
    tagline: '',
    parentBrandKitId: null,
    tokensJson: '{}',
    themePresetId: null,
    defaultColorScheme: 'system',
    allowDarkModeToggle: true,
    customCss: '',
    hideOttabaseBranding: false,
};

function draftOf(kit: BrandKitItem): KitDraft {
    return {
        name: kit.name ?? '',
        brandName: kit.brandName && kit.brandName !== UNNAMED_BRAND ? kit.brandName : '',
        tagline: kit.tagline ?? '',
        parentBrandKitId: kit.parentBrandKitId ?? null,
        tokensJson: kit.tokensJson ?? '{}',
        themePresetId: kit.themePresetId ?? null,
        defaultColorScheme: (kit.defaultColorScheme as KitDraft['defaultColorScheme']) ?? 'system',
        allowDarkModeToggle: kit.allowDarkModeToggle ?? true,
        customCss: kit.customCss ?? '',
        hideOttabaseBranding: kit.hideOttabaseBranding ?? false,
    };
}

const logosFrom = (kit: BrandKitItem | undefined): Logos => ({
    logoKey: kit?.logoKey ?? null,
    logoDarkKey: kit?.logoDarkKey ?? null,
    iconKey: kit?.iconKey ?? null,
    ogImageKey: kit?.ogImageKey ?? null,
    emailLogoKey: kit?.emailLogoKey ?? null,
});

/**
 * The studio: a small product painted with the kit, and beside it what a person can change, by what they would call it.
 * Every change shows at once and nothing is stored until it is saved.
 */
export function AdminBrandKitDetailPage() {
    const { kitId } = useParams({ strict: false }) as { kitId?: string };
    const isNew = !kitId || kitId === 'new';
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { config, refresh } = useBrand();

    const {
        data: kit,
        isLoading,
        error,
        refetch,
    } = useApiQuery<BrandKitItem>({
        entity: 'brand_kits',
        queryKey: ['detail', kitId],
        endpoint: `/api/brand/kits/${kitId}`,
        queryOptions: { enabled: !isNew, staleTime: 5000, meta: { errorPresentation: 'inline' } },
    });
    const { data: kitList } = useApiQuery<BrandKitItem[]>({
        entity: 'brand_kits',
        queryKey: ['list'],
        endpoint: '/api/brand/kits',
    });
    const { data: mappingList } = useApiQuery<LayoutMappingItem[]>({
        entity: 'layout_mappings',
        queryKey: ['list'],
        endpoint: '/api/brand/mappings',
        queryOptions: { enabled: !isNew },
    });
    const kits = useMemo(() => (Array.isArray(kitList) ? kitList : []), [kitList]);

    const [draft, setDraft] = useState<KitDraft>(EMPTY);
    const [logos, setLogos] = useState<Logos>(logosFrom(undefined));
    const saved = useMemo(() => (kit ? draftOf(kit) : EMPTY), [kit]);
    const parts = useMemo(() => changedParts(saved, draft), [saved, draft]);
    const dirty = parts.length > 0;

    // The kit arrives, and arrives again after a save or in another tab. Work in progress is never replaced: only a
    // draft with nothing in it, or the one that has just been stored, takes the server's version.
    const viewer = useTheme().resolvedTheme;
    const seededId = useRef<string | null>(null);
    const stored = useRef<KitDraft | null>(null);
    const current = useRef(draft);
    current.current = draft;
    useEffect(() => {
        if (!kit) return;
        const fresh = seededId.current !== kit.id;
        if (fresh || current.current === stored.current || !dirtyRef.current) {
            setDraft(draftOf(kit));
            setLogos(logosFrom(kit));
            if (fresh) {
                // The scheme it opens in; when that is the visitor's choice, the one you are in
                const first = kit.defaultColorScheme === 'system' ? viewer : kit.defaultColorScheme;
                setShow(first === 'dark' ? 'dark' : 'light');
            }
        }
        seededId.current = kit.id;
        stored.current = null;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only a kit arriving seeds; switching the page's theme does not
    }, [kit]);
    const dirtyRef = useRef(false);
    dirtyRef.current = dirty;

    usePageName(isNew ? 'New kit' : draft.name || kit?.name);

    // ── What the preview shows ──────────────────────────────────────────
    const [scene, setScene] = useState<PreviewScene>('app');
    const [show, setShow] = useState<Scheme | 'both'>(viewer === 'dark' ? 'dark' : 'light');
    const [lastScheme, setLastScheme] = useState<Scheme>('light');
    const scheme: Scheme = show === 'both' ? lastScheme : show;
    const [plays, setPlays] = useState(0);
    const [trial, setTrial] = useState<Tokens | null>(null);
    const narrow = useMediaQuery('(max-width: 1023px)');

    // Broken raw JSON leaves everything else standing on the last version that could be read
    const parsed = useMemo(() => parseTokens(draft.tokensJson), [draft.tokensJson]);
    const lastGood = useRef<Tokens>({});
    if (parsed) lastGood.current = parsed;
    const tokens = parsed ?? lastGood.current;

    const effective = useMemo(
        () =>
            effectiveTokens(
                {
                    id: kitId,
                    parentBrandKitId: draft.parentBrandKitId,
                    themePresetId: draft.themePresetId,
                    tokensJson: JSON.stringify(tokens),
                },
                kits,
            ),
        [kitId, draft.parentBrandKitId, draft.themePresetId, tokens, kits],
    );
    const themes = useMemo(() => bothThemes(effective), [effective]);
    const shownThemes = useMemo(() => (trial ? bothThemes(trial) : themes), [trial, themes]);

    const change = useCallback((patch: Partial<KitDraft>) => setDraft((before) => ({ ...before, ...patch })), []);
    const edit = useCallback(
        (next: (tokens: Tokens) => Tokens) =>
            setDraft((before) => {
                const now = parseTokens(before.tokensJson);
                return now ? { ...before, tokensJson: stringifyTokens(next(now)) } : before;
            }),
        [],
    );

    const parent = kits.find((item) => item.id === draft.parentBrandKitId);
    const preset = presetOf(draft, tokens);
    const studio: Studio = {
        tokens,
        effective,
        themes,
        preset,
        parent: parent ? { id: parent.id, name: parent.name } : null,
        scheme,
        setScheme: (next) => {
            setLastScheme(next);
            setShow((before) => (before === 'both' ? before : next));
        },
        write: (key, scope, value) => edit((now) => writeOver(now, preset.id, key, scope, value)),
        edit,
        tryOn: setTrial,
        play: () => setPlays((count) => count + 1),
    };

    // ── Saving ──────────────────────────────────────────────────────────
    const { blocker, allowNavigateRef } = useEditorLeaveGuard(dirty);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ['brand_kits'] });

    const saveMutation = useMutation({
        meta: { entity: 'brand_kits' },
        mutationFn: (body: Record<string, unknown>) =>
            isNew ? brandKitApi.create(body) : brandKitApi.update(kitId!, body),
        onSuccess: (result) => {
            toast.success(isNew ? 'Kit created' : 'Kit saved', SAVE_NOTICE);
            void invalidate();
            refresh();
            if (isNew) {
                allowNavigateRef.current = true;
                navigate({ to: '/admin/appearance/brand-kits/$kitId', params: { kitId: result.id } });
            }
        },
        onError: (failure) => {
            stored.current = null;
            toast.error(isNew ? 'The kit was not created' : 'The kit was not saved', {
                ...SAVE_NOTICE,
                description: reasonOf(failure, 'Nothing was lost. Try again in a moment.'),
            });
        },
    });
    // The foot of a new kit keeps clear of notices and of a focused field, as a save bar does
    useEffect(() => {
        if (!isNew) return;
        const { style } = document.documentElement;
        const before = style.scrollPaddingBottom;
        style.scrollPaddingBottom = '6rem';
        style.setProperty('--foot-rise', '4.5rem');
        return () => {
            style.scrollPaddingBottom = before;
            style.removeProperty('--foot-rise');
        };
    }, [isNew]);

    const deleteMutation = useMutation({
        meta: { entity: 'brand_kits' },
        mutationFn: () => brandKitApi.delete(kitId!),
        onSuccess: () => {
            toast.success('Kit deleted');
            // This page is still up for a moment: asking for its own kit again would find nothing
            void queryClient.invalidateQueries({ queryKey: ['brand_kits', 'detail', kitId], refetchType: 'none' });
            void queryClient.invalidateQueries({ queryKey: ['brand_kits', 'list'] });
            refresh();
            allowNavigateRef.current = true;
            navigate({ to: '/admin/appearance/brand-kits' });
        },
        onError: (error) =>
            toast.error('The kit was not deleted', { description: reasonOf(error, 'Another kit may follow it.') }),
    });
    const cloneMutation = useMutation({
        meta: { entity: 'brand_kits' },
        mutationFn: () => brandKitApi.clone(kitId!, `${kit?.name ?? 'Kit'}, copy`),
        onSuccess: (copy) => {
            toast.success('Kit duplicated');
            void invalidate();
            navigate({ to: '/admin/appearance/brand-kits/$kitId', params: { kitId: copy.id } });
        },
        onError: (error) => toast.error('The kit was not duplicated', { description: reasonOf(error) }),
    });

    const save = () => {
        if (saveMutation.isPending || (!isNew && !dirty)) return;
        if (!parsed) {
            // The server reads broken JSON as an empty kit, which would lose everything
            setOpen('tokens');
            toast.error('The raw tokens are not valid JSON', {
                ...SAVE_NOTICE,
                description: 'Fix them there, then save.',
            });
            return;
        }
        stored.current = draft;
        saveMutation.mutate({
            name: draft.name?.trim() || draft.brandName || 'New kit',
            brandName: draft.brandName.trim() || UNNAMED_BRAND,
            tagline: draft.tagline || undefined,
            parentBrandKitId: draft.parentBrandKitId || null,
            tokensJson: draft.tokensJson.trim() || undefined,
            themePresetId: draft.themePresetId,
            defaultColorScheme: draft.defaultColorScheme,
            allowDarkModeToggle: draft.allowDarkModeToggle,
            customCss: draft.customCss || undefined,
            hideOttabaseBranding: draft.hideOttabaseBranding,
        });
    };
    useHotkeys([['mod+s', save]]);

    const onLogo = useCallback(
        (field: LogoField, key: string | null) => {
            // Stored already. Only this key changes: fetching the kit again would drop the edits in progress.
            setLogos((before) => ({ ...before, [field]: key }));
            refresh();
        },
        [refresh],
    );

    const [open, setOpen] = useState<string>(isNew ? 'preset' : 'colour');
    const base = config?.r2PublicUrl ?? '';
    const art = logosOf(logos, base);
    const brand = useMemo(
        () => ({
            name: brandNameOf(draft.brandName),
            tagline: draft.tagline || undefined,
            logo: art.logo,
            logoDark: art.logoDark,
        }),
        [draft.brandName, draft.tagline, art.logo, art.logoDark],
    );

    if (error && !kit) {
        return <ApiErrorDisplay level={1} what="The kit" error={error} onRetry={() => void refetch()} />;
    }
    if (!isNew && (isLoading || !kit)) return <StudioSkeleton />;

    const title = isNew ? draft.name || 'New kit' : draft.name || kit?.name;
    const isDefault = Boolean(kit?.isDefault);
    const uses = kit && Array.isArray(mappingList) ? usesOf(kit.id, mappingList) : null;
    const panel = (content: ReactNode) =>
        parsed ? (
            content
        ) : (
            <Alert variant="warning">
                <AlertTitle>The raw tokens cannot be read</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-3">
                    Fix them first, so nothing you typed there is lost.
                    <Button size="sm" variant="outline" onClick={() => setOpen('tokens')}>
                        Go to the raw tokens
                    </Button>
                </AlertDescription>
            </Alert>
        );

    const PANELS: Array<{ id: string; label: string; summary?: ReactNode; content: ReactNode }> = [
        {
            id: 'preset',
            label: 'Starting point',
            summary: (
                <span className="truncate text-sm text-muted-foreground">
                    {preset.id
                        ? `${presetName(preset.id)}${preset.changed ? ', changed' : ''}`
                        : parent
                          ? `Follows ${parent.name}`
                          : 'Its own'}
                </span>
            ),
            content: panel(
                <PresetPanel
                    studio={studio}
                    onChoose={(id, next) => {
                        setTrial(null);
                        // "Default" has always been stored as no preset at all
                        const keep = parseTokens(draft.tokensJson)?.cursors;
                        change({
                            themePresetId: id === 'default' ? null : id,
                            tokensJson: stringifyTokens(keep === undefined ? next : { ...next, cursors: keep }),
                        });
                    }}
                    onFollowParent={() => change({ themePresetId: null, tokensJson: '{}' })}
                />,
            ),
        },
        {
            id: 'colour',
            label: 'Colour',
            summary: <ColourSummary studio={studio} />,
            content: panel(<ColourPanel studio={studio} />),
        },
        {
            id: 'type',
            label: 'Type',
            summary: <TypeSummary studio={studio} />,
            content: panel(<TypePanel studio={studio} />),
        },
        {
            id: 'shape',
            label: 'Shape',
            summary: <ShapeSummary studio={studio} />,
            content: panel(<ShapePanel studio={studio} />),
        },
        {
            id: 'motion',
            label: 'Motion',
            summary: <MotionSummary studio={studio} />,
            content: panel(<MotionPanel studio={studio} />),
        },
        {
            id: 'pointer',
            label: 'Cursors',
            summary: <PointerSummary studio={studio} />,
            content: panel(<PointerPanel studio={studio} />),
        },
        {
            id: 'name',
            label: 'Name',
            summary: <span className="truncate text-sm text-muted-foreground">{brandNameOf(draft.brandName)}</span>,
            content: (
                <IdentityPanel
                    draft={draft}
                    onChange={change}
                    kits={kits}
                    kitId={isNew ? undefined : kitId}
                    nameLocked={!isNew && kit?.appId === null}
                />
            ),
        },
        {
            id: 'art',
            label: 'Logo and pictures',
            summary: art.icon ? <img src={art.icon} alt="" className="size-5 object-contain" /> : undefined,
            content: (
                <ArtworkPanel
                    kitId={isNew ? undefined : kitId}
                    logos={logos}
                    base={base}
                    brandName={brandNameOf(draft.brandName)}
                    tagline={draft.tagline}
                    onChanged={onLogo}
                />
            ),
        },
        { id: 'behaviour', label: 'Behaviour and CSS', content: <BehaviourPanel draft={draft} onChange={change} /> },
        {
            id: 'tokens',
            label: 'Raw tokens',
            summary: parsed ? (
                <span className="font-mono text-xs text-muted-foreground">{'{ }'}</span>
            ) : (
                <span className="text-sm font-medium text-destructive-text">Not valid</span>
            ),
            content: <TokensPanel json={draft.tokensJson} onChange={(tokensJson) => change({ tokensJson })} />,
        },
    ];

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                // One small button beside the name: on a phone it stays there instead of taking a line of its own
                className={isNew ? undefined : 'flex-nowrap items-start sm:items-end'}
                title={
                    <>
                        <span className="min-w-0 truncate">{title}</span>
                        {isDefault && <Tag>App default</Tag>}
                    </>
                }
                description={
                    isNew ? (
                        'Start from a look you like and change what you do not.'
                    ) : uses ? (
                        <>
                            {sayUse(uses)}{' '}
                            <Link to="/admin/appearance/layouts" className="link-line text-foreground">
                                {uses.length ? 'Change where' : 'Choose where'}
                            </Link>
                        </>
                    ) : (
                        'Every change shows here first. Saving publishes it.'
                    )
                }
                actions={
                    !isNew && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label="More for this kit">
                                    <Ellipsis />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                    onClick={() => cloneMutation.mutate()}
                                    disabled={cloneMutation.isPending}
                                >
                                    <Copy />
                                    Duplicate
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => kit && downloadKit(kit, draft, logos)}>
                                    <Download />
                                    Download as a file
                                </DropdownMenuItem>
                                {!isDefault && (
                                    <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
                                            <Trash2 />
                                            Delete
                                        </DropdownMenuItem>
                                    </>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )
                }
            />

            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
                {/* On a phone it stays under the page's bar while the controls scroll beneath it */}
                <div className="sticky top-[var(--page-top)] z-20 -mx-4 bg-card px-4 pb-2 pt-3 sm:mx-0 sm:px-0 lg:top-[calc(var(--header-h)+1.25rem)] lg:z-0 lg:self-start lg:p-0">
                    <section
                        aria-label="Preview"
                        className="flex h-[42dvh] flex-col overflow-hidden rounded-2xl border bg-background lg:h-[calc(100dvh-var(--header-h)-6.5rem)] lg:min-h-[30rem]"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b bg-card px-2.5 py-2">
                            <ToggleGroup
                                type="single"
                                size="sm"
                                value={scene}
                                onValueChange={(value) => value && setScene(value as PreviewScene)}
                                aria-label="What to look at"
                            >
                                <ToggleGroupItem value="app">App</ToggleGroupItem>
                                <ToggleGroupItem value="page">Page</ToggleGroupItem>
                                <ToggleGroupItem value="parts">Parts</ToggleGroupItem>
                            </ToggleGroup>
                            <div className="flex items-center gap-1.5">
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Play the motion"
                                    onClick={studio.play}
                                >
                                    <Play className="draw-line" />
                                </Button>
                                <ToggleGroup
                                    type="single"
                                    size="sm"
                                    value={narrow && show === 'both' ? scheme : show}
                                    onValueChange={(value) => {
                                        if (!value) return;
                                        setShow(value as typeof show);
                                        if (value !== 'both') setLastScheme(value as Scheme);
                                    }}
                                    aria-label="Light or dark"
                                >
                                    <ToggleGroupItem value="light" aria-label="Light" data-icon-tip="">
                                        <Sun className="draw-line" />
                                    </ToggleGroupItem>
                                    <ToggleGroupItem value="dark" aria-label="Dark" data-icon-tip="">
                                        <Moon className="draw-line" />
                                    </ToggleGroupItem>
                                    {!narrow && (
                                        <ToggleGroupItem value="both" aria-label="Side by side" data-icon-tip="">
                                            <Columns2 className="draw-line" />
                                        </ToggleGroupItem>
                                    )}
                                </ToggleGroup>
                            </div>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
                            <AdminBrandKitErrorBoundary resetKey={draft.tokensJson}>
                                <BrandPreview
                                    themes={shownThemes}
                                    show={narrow && show === 'both' ? scheme : show}
                                    scene={scene}
                                    brand={brand}
                                    play={plays}
                                />
                            </AdminBrandKitErrorBoundary>
                        </div>
                    </section>
                </div>

                <Accordion
                    type="single"
                    collapsible
                    value={open}
                    onValueChange={(next) => {
                        setOpen(next);
                        setTrial(null);
                    }}
                    // The folding box clips what is in it, so it is a hair wider than its text: a focus ring stays whole and
                    // the controls keep the same left edge as the headings
                    className="min-w-0 border-t [&_[data-slot=accordion-content]>div]:px-1 [&_[data-slot=accordion-content]]:-mx-1"
                >
                    {PANELS.map((item) => (
                        <AccordionItem key={item.id} value={item.id}>
                            <AccordionTrigger className="h-13 py-0 text-[0.9375rem] font-semibold tracking-[-0.01em]">
                                {item.label}
                                {open !== item.id && item.summary && (
                                    <span className="ml-auto flex min-w-0 items-center font-sans font-normal">
                                        {item.summary}
                                    </span>
                                )}
                            </AccordionTrigger>
                            <AccordionContent className="pb-7 pt-1">{item.content}</AccordionContent>
                        </AccordionItem>
                    ))}
                </Accordion>
            </div>

            {isNew ? (
                <div className="sticky bottom-0 z-10 -mx-1 flex justify-end gap-2 border-t bg-card px-1 py-4">
                    <Button asChild variant="ghost">
                        <Link to="/admin/appearance/brand-kits">Cancel</Link>
                    </Button>
                    <Button onClick={save} loading={saveMutation.isPending}>
                        Create kit
                    </Button>
                </div>
            ) : (
                <SaveBar
                    show={dirty}
                    onDiscard={() => {
                        setTrial(null);
                        setDraft(saved);
                    }}
                    onSave={save}
                    saving={saveMutation.isPending}
                >
                    <NotSaved changes={parts} />
                </SaveBar>
            )}

            <UnsavedChangesDialog blocker={blocker} />
            <ConfirmDialog
                open={confirmDelete}
                onOpenChange={setConfirmDelete}
                title={`Delete ${kit?.name}?`}
                description="Its colours, type and pictures are gone for good. Addresses that use it fall back to the default kit."
                tone="destructive"
                primaryActionText="Delete the kit"
                secondaryActionText="Cancel"
                onConfirm={() => {
                    setConfirmDelete(false);
                    deleteMutation.mutate();
                }}
            />
        </div>
    );
}

const bothThemes = (tokens: Tokens) => ({ light: themeOf(tokens, 'light'), dark: themeOf(tokens, 'dark') });

function StudioSkeleton() {
    return (
        <div className="flex flex-col gap-7" aria-busy="true">
            <span className="sr-only">Loading the kit</span>
            <div className="flex flex-col gap-3">
                <Skeleton className="h-8 w-56" />
                <Skeleton className="h-4 w-80 max-w-full" />
            </div>
            <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
                <Skeleton className="h-[44dvh] rounded-2xl lg:h-[calc(100dvh-var(--header-h)-6.5rem)] lg:min-h-[30rem]" />
                <div className="hidden divide-y border-y lg:block">
                    {['w-28', 'w-16', 'w-12', 'w-14', 'w-16', 'w-20', 'w-14'].map((width, index) => (
                        <div key={index} className="flex h-13 items-center justify-between">
                            <Skeleton className={`h-3 ${width}`} />
                            <Skeleton className="h-3 w-10" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
