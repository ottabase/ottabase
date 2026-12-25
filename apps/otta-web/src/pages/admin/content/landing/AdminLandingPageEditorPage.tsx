// /admin/content/landing/$pageId: edit one page. Its sections are listed on the left and the page
// itself stands on the right: open a section and the preview goes to it, click one in the preview
// and it opens. The page's title, path, description and social image live in a "Page settings"
// sheet. Publishing is an explicit action, not a switch that waits for Save.

import { SAVE_NOTICE } from '@/components/editor/reasonOf';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { usePageName } from '@/hooks/usePageName';
import { getErrorMessage, isApiError } from '@/lib/api';
import {
    fieldErrors,
    getTheme,
    newSection,
    PageInputSchema,
    SECTION_TYPES,
    SECTIONS,
    type ColorScheme,
    type LandingPageData,
    type Section,
    type SectionType,
} from '@ottabase/ottalanding';
import { LandingPreview } from '@ottabase/ottalanding/react';
import {
    Alert,
    AlertDescription,
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyTitle,
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    PageHeader,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Skeleton,
    StatusChip,
    Switch,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { fileUrl } from '@ottabase/utils/media';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import {
    AlignLeft,
    ArrowDown,
    ArrowUp,
    ChevronRight,
    CircleHelp,
    ExternalLink,
    Images,
    LayoutGrid,
    Mail,
    Megaphone,
    MessageSquare,
    Monitor,
    Moon,
    PanelTop,
    Plus,
    Quote,
    Settings2,
    Smartphone,
    Sun,
    Tag,
    Trash2,
    type LucideIcon,
} from 'lucide-react';
import { useDeferredValue, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { FieldsForm, type FieldErrors } from './FieldsForm';
import { PreviewLinkDialog } from './PreviewLinkDialog';
import { ShareCardEditor } from './ShareCardEditor';
import { withPageShareImage } from './shareImage';
import { LANDING_QUERY_KEY, landingApi, publicUrl, useLanding, type LandingState, type PageDraft } from './landingApi';

const SECTION_ICONS: Record<SectionType, LucideIcon> = {
    hero: PanelTop,
    logos: Images,
    features: LayoutGrid,
    testimonials: Quote,
    pricing: Tag,
    faq: CircleHelp,
    cta: Megaphone,
    contact: MessageSquare,
    signup: Mail,
    text: AlignLeft,
};

/** A section's name within a sentence: "call to action", but "FAQ". */
const inSentence = (label: string) => (label === label.toUpperCase() ? label : label.toLowerCase());

/** The two widths the page is previewed at. The themes lay themselves out by it, so this is the real phone page. */
const DEVICES = { desktop: 1280, phone: 390 } as const;

const toDraft = ({ id: _id, updatedAt: _u, ...draft }: LandingPageData): PageDraft => draft;

/** Fields edited in the Page settings sheet: an error in one of them opens it. */
const SETTINGS_ERROR = /^(title|path|description|share)(\.|$)/;

export function AdminLandingPageEditorPage() {
    const { pageId } = useParams({ strict: false }) as { pageId: string };
    const { data, isLoading, error, refetch } = useLanding();
    const page = data?.pages.find((p) => p.id === pageId);

    usePageName(page?.title);
    if (isLoading) {
        return (
            <div className="flex flex-col gap-8" aria-busy="true">
                <span className="sr-only">Loading the page…</span>
                <Skeleton className="h-8 w-64" />
                <div className="grid gap-6 xl:grid-cols-[23rem_minmax(0,1fr)]">
                    <Skeleton className="h-96 rounded-xl" />
                    <Skeleton className="h-[32rem] rounded-xl" />
                </div>
            </div>
        );
    }
    if (error && !data)
        return <ApiErrorDisplay level={1} what="The page" error={error} onRetry={() => void refetch()} />;
    if (!data || !page) {
        return (
            <Empty>
                <EmptyTitle level={1}>There is no such page</EmptyTitle>
                <EmptyDescription>It may have been deleted since you last looked.</EmptyDescription>
                <EmptyContent>
                    <Button asChild variant="outline">
                        <Link to="/admin/content/landing">See all pages</Link>
                    </Button>
                </EmptyContent>
            </Empty>
        );
    }
    return <Editor key={page.id} state={data} page={page} />;
}

function Editor({ state, page }: { state: LandingState; page: LandingPageData }) {
    const queryClient = useQueryClient();
    const saved = useMemo(() => toDraft(page), [page]);
    const [draft, setDraft] = useState<PageDraft>(saved);
    const [errors, setErrors] = useState<FieldErrors>({});
    const [open, setOpen] = useState<Set<string>>(() => new Set());
    const [settingsOpen, setSettingsOpen] = useState(false);
    // The section last opened or typed in: the preview frames it and goes to it.
    const [focusId, setFocusId] = useState<string>();
    const [removing, setRemoving] = useState<Section | null>(null);
    const [device, setDevice] = useState<keyof typeof DEVICES>(() =>
        // On a phone the desktop page would be too small to read.
        window.innerWidth < 640 ? 'phone' : 'desktop',
    );
    /** Below the two-column width only one of the two is on screen. */
    const [pane, setPane] = useState<'edit' | 'preview'>('edit');
    const stage = useRef<HTMLDivElement>(null);
    const [previewScheme, setPreviewScheme] = useState<ColorScheme>(() => getTheme(state.site.theme).scheme);
    // A page can hold ~512 KB of sections: serialise the saved side once, not on every keystroke.
    const savedJson = useMemo(() => JSON.stringify(saved), [saved]);
    const dirty = JSON.stringify(draft) !== savedJson;
    const { blocker } = useEditorLeaveGuard(dirty);
    // The preview is a whole page: let it trail the typing rather than block it.
    const previewSections = useDeferredValue(draft.sections);
    const liveUrl = page.published ? publicUrl(state.site, page.path) : undefined;

    const save = useMutation({
        mutationFn: async (next: PageDraft) => {
            const { page: withImage, warning } = await withPageShareImage(page.id, next, state.site);
            return { ...(await landingApi.savePage(page.id, withImage)), warning };
        },
        onSuccess: ({ page: updated, warning }) => {
            queryClient.setQueryData<LandingState>(
                LANDING_QUERY_KEY,
                (old) => old && { ...old, pages: old.pages.map((p) => (p.id === updated.id ? updated : p)) },
            );
            // Adopt the server's normalised copy (trimmed text, schema key order) so the page is clean again.
            setDraft(toDraft(updated));
            setErrors({});
            toast.success(
                updated.published === page.published
                    ? updated.published
                        ? 'Page saved'
                        : 'Draft saved'
                    : updated.published
                      ? 'Page published'
                      : 'Page unpublished',
                SAVE_NOTICE,
            );
            if (warning) toast.warning(warning);
        },
        onError: (err) => {
            if (isApiError(err) && err.fieldErrors) showErrors(err.fieldErrors);
            toast.error(getErrorMessage(err), SAVE_NOTICE);
        },
    });

    const showErrors = (next: FieldErrors) => {
        setErrors(next);
        // Bring every problem into view: open the sections that have one, and the settings sheet.
        const withErrors = Object.keys(next).flatMap((k) => /^sections\.(\d+)\./.exec(k)?.[1] ?? []);
        setOpen((prev) => new Set([...prev, ...withErrors.map((i) => draft.sections[Number(i)]?.id).filter(Boolean)]));
        if (Object.keys(next).some((k) => SETTINGS_ERROR.test(k))) setSettingsOpen(true);
    };

    /** Save the page; `published` publishes or unpublishes it in the same step. */
    const submit = (published = draft.published) => {
        const parsed = PageInputSchema.safeParse({ ...draft, published });
        if (!parsed.success) {
            showErrors(fieldErrors(parsed.error));
            toast.error('Some fields need another look.', SAVE_NOTICE);
            return;
        }
        save.mutate(parsed.data as PageDraft);
    };
    const onFormSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (dirty) submit();
    };

    const setSections = (sections: Section[]) => setDraft((d) => ({ ...d, sections }));
    const addSection = (type: SectionType) => {
        const section = newSection(type);
        setSections([...draft.sections, section]);
        setOpen((prev) => new Set(prev).add(section.id));
        setFocusId(section.id);
    };
    const removeSection = (id: string) => {
        setSections(draft.sections.filter((s) => s.id !== id));
        if (focusId === id) setFocusId(undefined);
    };
    const moveSection = (from: number, to: number) => {
        const next = [...draft.sections];
        const [s] = next.splice(from, 1);
        next.splice(to, 0, s);
        setSections(next);
    };
    const toggle = (id: string) => {
        const opening = !open.has(id);
        setOpen((prev) => {
            const next = new Set(prev);
            if (opening) next.add(id);
            else next.delete(id);
            return next;
        });
        setFocusId(opening ? id : undefined);
    };
    /** From the preview: open the section that was clicked and bring its form into view. */
    const pick = (id: string) => {
        setOpen((prev) => new Set(prev).add(id));
        setFocusId(id);
        setPane('edit');
        requestAnimationFrame(() =>
            document.getElementById(`section-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
        );
    };
    const labelOf = (id: string) => {
        const section = draft.sections.find((s) => s.id === id);
        return section && SECTIONS[section.type].label;
    };
    const settingsErrors = Object.keys(errors).some((k) => SETTINGS_ERROR.test(k));

    return (
        <div className="flex flex-col gap-8">
            <UnsavedChangesDialog blocker={blocker} />
            <PageHeader
                title={
                    <>
                        <span className="min-w-0 truncate">{draft.title || 'Untitled page'}</span>
                        {!page.published && (
                            <StatusChip tone="neutral" className="font-sans tracking-normal">
                                Draft
                            </StatusChip>
                        )}
                    </>
                }
                description={
                    liveUrl ? (
                        <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="link-line inline-flex items-center gap-1.5 font-mono text-sm"
                        >
                            {page.path}
                            <ExternalLink className="size-3.5" aria-hidden />
                            <span className="sr-only">(opens the live page)</span>
                        </a>
                    ) : (
                        <span className="font-mono text-sm">{page.path}</span>
                    )
                }
                actions={
                    <>
                        {dirty && (
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => (setDraft(saved), setErrors({}), setFocusId(undefined))}
                            >
                                Discard
                            </Button>
                        )}
                        {page.published && (
                            <Button
                                type="button"
                                variant="ghost"
                                disabled={save.isPending}
                                onClick={() => submit(false)}
                            >
                                Unpublish
                            </Button>
                        )}
                        {/* Published pages are public already; a draft gets a private preview link. */}
                        {!page.published && <PreviewLinkDialog site={state.site} pageId={page.id} path={page.path} />}
                        <Button type="button" variant="outline" onClick={() => setSettingsOpen(true)}>
                            <Settings2 className="draw-line" aria-hidden />
                            Page settings
                            {settingsErrors && (
                                <>
                                    <span className="size-2 rounded-full bg-destructive" aria-hidden />
                                    <span className="sr-only">(has errors)</span>
                                </>
                            )}
                        </Button>
                        {page.published ? (
                            <Button type="button" disabled={!dirty} loading={save.isPending} onClick={() => submit()}>
                                Save changes
                            </Button>
                        ) : (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={!dirty || save.isPending}
                                    onClick={() => submit(false)}
                                >
                                    Save draft
                                </Button>
                                <Button type="button" loading={save.isPending} onClick={() => submit(true)}>
                                    Publish
                                </Button>
                            </>
                        )}
                    </>
                }
            />

            <ToggleGroup
                type="single"
                value={pane}
                onValueChange={(v) => v && setPane(v as typeof pane)}
                aria-label="Show"
                className="w-fit xl:hidden"
            >
                <ToggleGroupItem value="edit">Sections</ToggleGroupItem>
                <ToggleGroupItem value="preview">Preview</ToggleGroupItem>
            </ToggleGroup>

            <div className="grid items-start gap-x-6 xl:grid-cols-[23rem_minmax(0,1fr)]">
                {/* Editing column: its own form, so the preview's forms are never nested inside it */}
                <form
                    onSubmit={onFormSubmit}
                    className={`flex min-w-0 flex-col gap-3 ${pane === 'edit' ? '' : 'max-xl:hidden'}`}
                    aria-labelledby="page-sections"
                >
                    <div className="flex h-9 items-center justify-between">
                        <h2 id="page-sections" className="font-semibold tracking-[-0.01em]">
                            Sections{' '}
                            <span className="ml-0.5 font-normal tabular-nums text-muted-foreground">
                                {draft.sections.length}
                            </span>
                        </h2>
                        <AddSectionMenu onAdd={addSection} />
                    </div>
                    {/* Page-level problems (e.g. too much content) that belong to no single field */}
                    {errors.sections?.[0] && (
                        <Alert variant="destructive">
                            <AlertDescription>{errors.sections[0]}</AlertDescription>
                        </Alert>
                    )}
                    {draft.sections.length === 0 ? (
                        <Empty>
                            <EmptyTitle>Nothing on this page yet</EmptyTitle>
                            <EmptyDescription>
                                Say what it is first. A hero does that; the rest can follow in any order.
                            </EmptyDescription>
                            <EmptyContent>
                                <Button type="button" variant="outline" onClick={() => addSection('hero')}>
                                    Add a hero
                                </Button>
                            </EmptyContent>
                        </Empty>
                    ) : (
                        <ol className="divide-y overflow-hidden rounded-xl border">
                            {draft.sections.map((section, i) => {
                                const prefix = `sections.${i}.`;
                                const hasErrors = Object.keys(errors).some((k) => k.startsWith(prefix));
                                const expanded = open.has(section.id);
                                const def = SECTIONS[section.type];
                                const Icon = SECTION_ICONS[section.type];
                                const data = section.data as Record<string, unknown>;
                                const focused = section.id === focusId;
                                return (
                                    <li key={section.id} id={`section-${section.id}`} className="scroll-mt-24">
                                        <div
                                            className={`group/row flex items-center gap-0.5 pr-1.5 transition duration-fast ${focused ? 'bg-accent' : 'hover:bg-muted/60'}`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => toggle(section.id)}
                                                aria-expanded={expanded}
                                                className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-md pl-2.5 pr-1 text-left -outline-offset-2"
                                            >
                                                <ChevronRight
                                                    className={`size-4 shrink-0 text-muted-foreground transition-transform duration-normal ${expanded ? 'rotate-90' : ''}`}
                                                    aria-hidden
                                                />
                                                <Icon
                                                    className={`draw-line size-4 shrink-0 ${focused ? 'text-accent-foreground' : 'text-muted-foreground'}`}
                                                    aria-hidden
                                                />
                                                <span className="min-w-0 flex-1">
                                                    <span className="flex items-center gap-2 text-sm font-medium leading-tight">
                                                        <span>{def.label}</span>
                                                        {hasErrors && (
                                                            <span className="text-xs text-destructive-text">
                                                                Needs a look
                                                            </span>
                                                        )}
                                                    </span>
                                                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                                        {(data.title as string) || def.description}
                                                    </span>
                                                </span>
                                            </button>
                                            {/* Quiet until the row is pointed at or focused; always there where nothing hovers. */}
                                            <div className="flex shrink-0 items-center opacity-0 transition-opacity duration-fast group-focus-within/row:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100">
                                                <RowAction
                                                    label="Move up"
                                                    disabled={i === 0}
                                                    onClick={() => moveSection(i, i - 1)}
                                                >
                                                    <ArrowUp />
                                                </RowAction>
                                                <RowAction
                                                    label="Move down"
                                                    disabled={i === draft.sections.length - 1}
                                                    onClick={() => moveSection(i, i + 1)}
                                                >
                                                    <ArrowDown />
                                                </RowAction>
                                                <RowAction
                                                    label={`Remove ${inSentence(def.label)} section`}
                                                    destructive
                                                    onClick={() =>
                                                        // An untouched section goes without a question.
                                                        Object.keys(data).length
                                                            ? setRemoving(section)
                                                            : removeSection(section.id)
                                                    }
                                                >
                                                    <Trash2 />
                                                </RowAction>
                                            </div>
                                        </div>
                                        {expanded && (
                                            <div
                                                className="border-t p-4"
                                                // Typing anywhere in it brings the preview back to this section.
                                                onFocus={() => setFocusId(section.id)}
                                            >
                                                <FieldsForm
                                                    fields={def.fields}
                                                    value={data}
                                                    onChange={(next) =>
                                                        setSections(
                                                            draft.sections.map((s) =>
                                                                s.id === section.id
                                                                    ? ({ ...s, data: next } as Section)
                                                                    : s,
                                                            ),
                                                        )
                                                    }
                                                    errors={errors}
                                                    path={`${prefix}data.`}
                                                    // Copy is what gets edited here: one column, so headlines aren't cut off.
                                                    columns={1}
                                                />
                                            </div>
                                        )}
                                    </li>
                                );
                            })}
                        </ol>
                    )}
                </form>

                {/* The page itself, as it will look, changing with the typing */}
                <aside
                    className={`flex min-w-0 flex-col gap-3 xl:sticky xl:top-[calc(var(--header-h)+1rem)] ${pane === 'preview' ? '' : 'max-xl:hidden'}`}
                    aria-label="Preview"
                >
                    <div className="flex h-9 items-center justify-between gap-3">
                        <p className="min-w-0 truncate text-sm text-muted-foreground max-sm:hidden">
                            Click a part of the page to edit it
                        </p>
                        <div className="flex shrink-0 items-center gap-2">
                            <ToggleGroup
                                type="single"
                                size="sm"
                                value={device}
                                onValueChange={(v) => v && setDevice(v as typeof device)}
                                aria-label="Preview width"
                            >
                                <ToggleGroupItem value="desktop" aria-label="Desktop" data-icon-tip="">
                                    <Monitor aria-hidden />
                                </ToggleGroupItem>
                                <ToggleGroupItem value="phone" aria-label="Phone" data-icon-tip="">
                                    <Smartphone aria-hidden />
                                </ToggleGroupItem>
                            </ToggleGroup>
                            <ToggleGroup
                                type="single"
                                size="sm"
                                value={previewScheme}
                                onValueChange={(v) => v && setPreviewScheme(v as ColorScheme)}
                                aria-label="Preview colour scheme"
                            >
                                <ToggleGroupItem value="light" aria-label="Light" data-icon-tip="">
                                    <Sun aria-hidden />
                                </ToggleGroupItem>
                                <ToggleGroupItem value="dark" aria-label="Dark" data-icon-tip="">
                                    <Moon aria-hidden />
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </div>
                    </div>
                    <div
                        ref={stage}
                        className={`h-[calc(100dvh-var(--header-h)-12.5rem)] min-h-96 overflow-y-auto overscroll-contain rounded-xl border ${device === 'phone' ? 'bg-muted py-6' : 'bg-card'}`}
                    >
                        <LandingPreview
                            site={state.site}
                            sections={previewSections}
                            currentPath={draft.path}
                            title={draft.title}
                            scheme={previewScheme}
                            width={DEVICES[device]}
                            className={device === 'phone' ? 'mx-auto rounded-2xl border shadow-lg' : undefined}
                            focusId={focusId}
                            scroller={stage}
                            onPick={pick}
                            nameOf={labelOf}
                        />
                    </div>
                </aside>
            </div>

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(next) => !next && setRemoving(null)}
                title={`Remove the ${removing ? inSentence(SECTIONS[removing.type].label) : ''} section?`}
                description="What you wrote in it goes from this draft. Nothing changes on the site until you save."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Remove section"
                onConfirm={() => {
                    if (removing) removeSection(removing.id);
                    setRemoving(null);
                }}
            />

            <PageSettingsSheet
                open={settingsOpen}
                onOpenChange={setSettingsOpen}
                draft={draft}
                setDraft={setDraft}
                errors={errors}
                isHome={page.path === '/'}
                state={state}
            />
        </div>
    );
}

/** Title, path, description and social image: set once, changed rarely, saved with the page. */
function PageSettingsSheet(props: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    draft: PageDraft;
    setDraft: React.Dispatch<React.SetStateAction<PageDraft>>;
    errors: FieldErrors;
    isHome: boolean;
    state: LandingState;
}) {
    const { draft, setDraft, errors, isHome, state } = props;
    return (
        <Sheet open={props.open} onOpenChange={props.onOpenChange}>
            <SheetContent>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        props.onOpenChange(false);
                    }}
                    className="flex min-h-full flex-col gap-8"
                >
                    <SheetHeader>
                        <SheetTitle>Page settings</SheetTitle>
                        <SheetDescription>They are saved together with the page.</SheetDescription>
                    </SheetHeader>

                    <div className="flex flex-col gap-6">
                        <Field className="gap-2" data-invalid={errors.title ? true : undefined}>
                            <FieldLabel htmlFor="page-title">Title</FieldLabel>
                            <Input
                                id="page-title"
                                value={draft.title}
                                aria-invalid={errors.title ? true : undefined}
                                aria-describedby="page-title-note"
                                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                            />
                            {errors.title ? (
                                <FieldError id="page-title-note">{errors.title[0]}</FieldError>
                            ) : (
                                <FieldDescription id="page-title-note">
                                    In the browser tab and at the top of a search result.
                                </FieldDescription>
                            )}
                        </Field>
                        <Field className="gap-2" data-invalid={errors.path ? true : undefined}>
                            <FieldLabel htmlFor="page-path">Path</FieldLabel>
                            <Input
                                id="page-path"
                                className="font-mono text-sm"
                                value={draft.path}
                                disabled={isHome}
                                aria-invalid={errors.path ? true : undefined}
                                aria-describedby="page-path-note"
                                onChange={(e) => setDraft((d) => ({ ...d, path: e.target.value }))}
                            />
                            {errors.path ? (
                                <FieldError id="page-path-note">{errors.path[0]}</FieldError>
                            ) : (
                                <FieldDescription id="page-path-note">
                                    {isHome
                                        ? 'The home page always lives at /.'
                                        : 'Small letters and dashes, like /pricing. Old links do not follow a change.'}
                                </FieldDescription>
                            )}
                        </Field>
                        <Field className="gap-2">
                            <FieldLabel htmlFor="page-description">Description</FieldLabel>
                            <Textarea
                                id="page-description"
                                rows={3}
                                value={draft.description}
                                aria-describedby="page-description-note"
                                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                            />
                            <FieldDescription id="page-description-note">
                                A sentence or two, shown under the title in search results and link previews.
                            </FieldDescription>
                        </Field>
                    </div>

                    <section className="flex flex-col gap-5 border-t pt-6" aria-label="Social image">
                        <Field orientation="horizontal">
                            <FieldContent>
                                <FieldLabel htmlFor="page-share">Use a custom image for this page</FieldLabel>
                                <FieldDescription>
                                    {draft.share
                                        ? 'It carries this page’s title and description unless you write something else.'
                                        : 'Shared links to this page show the site’s social image.'}
                                </FieldDescription>
                            </FieldContent>
                            <Switch
                                id="page-share"
                                checked={Boolean(draft.share)}
                                // A new card starts from the site's look, with this page's title.
                                onCheckedChange={(on) =>
                                    setDraft((d) => ({
                                        ...d,
                                        share: on
                                            ? {
                                                  color: state.site.share?.color,
                                                  background: state.site.share?.background,
                                              }
                                            : undefined,
                                    }))
                                }
                            />
                        </Field>
                        {draft.share ? (
                            <ShareCardEditor
                                value={draft.share}
                                onChange={(share) => setDraft((d) => ({ ...d, share }))}
                                site={state.site}
                                defaults={{ heading: draft.title, subtext: draft.description }}
                                errors={errors}
                                path="share."
                            />
                        ) : state.site.share?.image ? (
                            <img
                                src={fileUrl(state.site.share.image)}
                                alt="The site’s social image"
                                className="aspect-[1200/630] w-full rounded-lg border"
                            />
                        ) : (
                            <p className="text-sm text-muted-foreground">
                                The site has no social image yet. One is drawn the next time you save the site settings.
                            </p>
                        )}
                    </section>

                    <SheetFooter>
                        <Button type="submit">Done</Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}

function RowAction(props: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    destructive?: boolean;
    children: React.ReactNode;
}) {
    return (
        <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={`text-muted-foreground [&_svg]:size-3.5 ${props.destructive ? 'hover:text-destructive-text' : ''}`}
            disabled={props.disabled}
            onClick={props.onClick}
            aria-label={props.label}
        >
            {props.children}
        </Button>
    );
}

function AddSectionMenu({ onAdd }: { onAdd: (type: SectionType) => void }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                    <Plus className="draw-line" aria-hidden />
                    Add section
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[70dvh] w-80 overflow-y-auto">
                {SECTION_TYPES.map((type) => {
                    const Icon = SECTION_ICONS[type];
                    return (
                        <DropdownMenuItem key={type} onSelect={() => onAdd(type)} className="items-start gap-3 py-2">
                            <Icon className="draw-line mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0">
                                <span className="block font-medium">{SECTIONS[type].label}</span>
                                <span className="block text-xs leading-relaxed text-muted-foreground">
                                    {SECTIONS[type].description}
                                </span>
                            </span>
                        </DropdownMenuItem>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
