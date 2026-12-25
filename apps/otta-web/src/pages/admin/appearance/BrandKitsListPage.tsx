import { reasonOf } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { brandNameOf } from '@/hooks/useAppBrand';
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
    Skeleton,
    Tag,
} from '@ottabase/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Copy, Ellipsis, GitBranch, Palette, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { brandKitApi, type BrandKitItem, type LayoutMappingItem } from './brand/brandApi';
import { KitPoster } from './brand/KitPoster';
import { logosOf } from './brand/panels/ArtworkPanel';
import { presetName } from './brand/studio';
import { effectiveTokens, faceName, presetOf, themeOf, type Scheme } from './brand/tokens';
import { sayUse, usesOf } from './brand/usage';

/** Every kit as a poster drawn from its own tokens. The one that paints the app leads. */
export function AdminBrandKitsListPage() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { config } = useBrand();
    const viewer: Scheme = useTheme().resolvedTheme === 'dark' ? 'dark' : 'light';
    const [removing, setRemoving] = useState<BrandKitItem | null>(null);

    const {
        data: kits = [],
        isLoading,
        error,
        refetch,
    } = useApiQuery<BrandKitItem[]>({ entity: 'brand_kits', queryKey: ['list'], endpoint: '/api/brand/kits' });
    const { data: mappingList } = useApiQuery<LayoutMappingItem[]>({
        entity: 'layout_mappings',
        queryKey: ['list'],
        endpoint: '/api/brand/mappings',
    });
    const mappings = Array.isArray(mappingList) ? mappingList : null;

    const sorted = useMemo(
        () => [...kits].sort((a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault))),
        [kits],
    );
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ['brand_kits'] });

    const cloneMutation = useMutation({
        meta: { entity: 'brand_kits' },
        mutationFn: (kit: BrandKitItem) => brandKitApi.clone(kit.id, `${kit.name}, copy`),
        onSuccess: (kit) => {
            toast.success('Kit duplicated');
            void invalidate();
            navigate({ to: '/admin/appearance/brand-kits/$kitId', params: { kitId: kit.id } });
        },
        onError: (error) => toast.error('The kit was not duplicated', { description: reasonOf(error) }),
    });
    const deleteMutation = useMutation({
        meta: { entity: 'brand_kits' },
        mutationFn: (id: string) => brandKitApi.delete(id),
        onSuccess: () => {
            toast.success('Kit deleted');
            void invalidate();
        },
        onError: (error) =>
            toast.error('The kit was not deleted', { description: reasonOf(error, 'Another kit may follow it.') }),
    });

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Brand kits"
                description="A kit is a whole look: colour, type, shape, motion and logo. Different addresses can wear different kits."
                actions={
                    kits.length > 0 && (
                        <Button asChild>
                            <Link to="/admin/appearance/brand-kits/new">
                                <Plus className="draw-line" />
                                New kit
                            </Link>
                        </Button>
                    )
                }
            />

            {isLoading ? (
                <div className={GRID} aria-busy="true">
                    <span className="sr-only">Loading brand kits</span>
                    {[0, 1, 2].map((index) => (
                        <div key={index} className="flex flex-col gap-3">
                            <Skeleton className="aspect-[4/3] rounded-xl" />
                            <Skeleton className="h-3.5 w-2/5" />
                            <Skeleton className="h-3 w-3/5" />
                        </div>
                    ))}
                </div>
            ) : error && kits.length === 0 ? (
                <ApiErrorDisplay what="The kits" error={error} onRetry={() => void refetch()} />
            ) : kits.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <Palette />
                    </EmptyIcon>
                    <EmptyTitle>No kit yet</EmptyTitle>
                    <EmptyDescription>
                        The app wears the look it came with. Make a kit to give it your own colours and type.
                    </EmptyDescription>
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
                <ul className={GRID}>
                    {sorted.map((kit) => (
                        <KitCard
                            key={kit.id}
                            kit={kit}
                            kits={kits}
                            uses={mappings && usesOf(kit.id, mappings)}
                            viewer={viewer}
                            filesAt={config?.r2PublicUrl ?? ''}
                            busy={cloneMutation.isPending || deleteMutation.isPending}
                            onClone={() => cloneMutation.mutate(kit)}
                            onDelete={() => setRemoving(kit)}
                        />
                    ))}
                </ul>
            )}

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Delete ${removing?.name ?? 'this kit'}?`}
                description="Its colours, type and pictures are gone for good. Addresses that use it fall back to the default kit."
                tone="destructive"
                primaryActionText="Delete"
                secondaryActionText="Cancel"
                onConfirm={() => {
                    if (removing) deleteMutation.mutate(removing.id);
                    setRemoving(null);
                }}
            />
        </div>
    );
}

const GRID = 'grid gap-x-7 gap-y-10 sm:grid-cols-2 xl:grid-cols-3';

function KitCard({
    kit,
    kits,
    uses,
    viewer,
    filesAt,
    busy,
    onClone,
    onDelete,
}: {
    kit: BrandKitItem;
    kits: BrandKitItem[];
    /** Null while the address rules have not loaded: nothing is said about use then. */
    uses: string[] | null;
    viewer: Scheme;
    filesAt: string;
    busy: boolean;
    onClone: () => void;
    onDelete: () => void;
}) {
    // The scheme it opens in, or the viewer's own when it leaves that to them
    const scheme: Scheme =
        kit.defaultColorScheme === 'dark' ? 'dark' : kit.defaultColorScheme === 'light' ? 'light' : viewer;
    const { theme, faces, origin } = useMemo(() => {
        const tokens = effectiveTokens(kit, kits);
        const resolved = themeOf(tokens, scheme, kit.themePresetId);
        const preset = presetOf(kit, tokens);
        const heading = faceName(resolved.typography.heading?.fontFamily);
        const body = faceName(resolved.typography.body?.fontFamily);
        return {
            theme: resolved,
            faces: heading === body ? heading : `${heading} and ${body}`,
            origin: preset.id ? `${presetName(preset.id)}${preset.changed ? ', changed' : ''}` : 'Its own look',
        };
    }, [kit, kits, scheme]);
    const art = logosOf(kit, filesAt);
    const inUse = Boolean(uses?.length);

    return (
        <li className="group/kit relative flex min-w-0 flex-col gap-3.5">
            <div className="overflow-hidden rounded-xl border transition duration-normal ease-theme group-hover/kit:border-input group-hover/kit:shadow-md group-has-[a:focus-visible]/kit:outline-2 group-has-[a:focus-visible]/kit:outline-offset-2 group-has-[a:focus-visible]/kit:outline-ring">
                <KitPoster
                    theme={theme}
                    scheme={scheme}
                    word={brandNameOf(kit.brandName)}
                    logo={scheme === 'dark' ? (art.logoDark ?? art.logo) : art.logo}
                    className="rounded-none"
                />
            </div>
            <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex min-w-0 items-center gap-2">
                        <h2 className="min-w-0 truncate text-base font-semibold tracking-[-0.02em]">
                            {/* The whole card is the link; the menu sits above it */}
                            <Link
                                to="/admin/appearance/brand-kits/$kitId"
                                params={{ kitId: kit.id }}
                                className="outline-hidden after:absolute after:inset-0 after:content-['']"
                            >
                                {kit.name}
                            </Link>
                        </h2>
                        {kit.isDefault && <Tag>App default</Tag>}
                    </div>
                    {uses && (
                        <p className={inUse ? 'text-sm text-subtle-foreground' : 'text-sm text-muted-foreground'}>
                            {sayUse(uses)}
                        </p>
                    )}
                    <p className="flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
                        {kit.parentBrandKitName && <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />}
                        <span className="truncate">
                            {kit.parentBrandKitName ? `Follows ${kit.parentBrandKitName}` : origin}, {faces}
                        </span>
                    </p>
                    {!kit.appId && (
                        <p className="flex items-center gap-1.5 text-[0.8125rem] text-warning-text">
                            <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                            Shared by every app here
                        </p>
                    )}
                </div>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Actions for ${kit.name}`}
                            className="relative z-10 -mr-2 -mt-1 shrink-0"
                        >
                            <Ellipsis />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={onClone} disabled={busy}>
                            <Copy />
                            Duplicate
                        </DropdownMenuItem>
                        {!kit.isDefault && (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive" onClick={onDelete} disabled={busy}>
                                    <Trash2 />
                                    Delete
                                </DropdownMenuItem>
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </li>
    );
}
