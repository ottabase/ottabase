// /admin/content/landing: the landing site, one job per tab: Pages (what's on it), Design (how it
// looks), Navigation (how people move around it) and Settings (what it is called, where it lives,
// how it is shared). Design, Navigation and Settings edit one draft with a shared save bar.

import { SAVE_NOTICE } from '@/components/editor/reasonOf';
import { NotSaved } from '@/components/editor/NotSaved';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { getErrorMessage, isApiError } from '@/lib/api';
import {
    fieldErrors,
    SITE_FIELDS,
    SiteSettingsSchema,
    themeAccent,
    THEMES,
    type LandingPageData,
    type SiteSettings,
    type ThemeId,
} from '@ottabase/ottalanding';
import { LandingPreview } from '@ottabase/ottalanding/react';
import {
    Alert,
    AlertDescription,
    Button,
    ChoiceTile,
    ChoiceTiles,
    ConfirmDialog,
    CountBadge,
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    PageHeader,
    PageSection,
    SaveBar,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Skeleton,
    StatusChip,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from '@ottabase/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ExternalLink, Inbox, Plus, Trash2 } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { FieldsForm, type FieldErrors } from './FieldsForm';
import { ShareCardEditor } from './ShareCardEditor';
import { withSiteShareImage } from './shareImage';
import {
    LANDING_QUERY_KEY,
    landingApi,
    publicUrl,
    slugPath,
    useLanding,
    useLeads,
    type LandingState,
} from './landingApi';

/** The host of a stored address, or the address itself if it doesn't parse (a header must never throw). */
function hostOf(url: string): string {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}

const TABS = ['pages', 'design', 'navigation', 'settings'] as const;
type Tab = (typeof TABS)[number];

/** Which tab edits which setting, so a validation error can bring its field into view. */
const TAB_OF: Record<string, Tab> = {
    logo: 'design',
    favicon: 'design',
    logoIncludesName: 'design',
    brandColor: 'design',
    nav: 'navigation',
    navCtaLabel: 'navigation',
    navCtaHref: 'navigation',
    footerLinks: 'navigation',
    footerNote: 'navigation',
};

/** What the save bar calls a setting, where its label would not read well in a list. */
const SAID_AS: Partial<Record<string, string>> = {
    logoIncludesName: 'name beside the logo',
    siteUrl: 'public URL',
    leadEmail: 'address for new entries',
    navCtaLabel: 'header button',
    navCtaHref: 'header button',
};

function changedSettings(before: SiteSettings, after: SiteSettings): string[] {
    const fields = Object.entries(SITE_FIELDS) as [keyof SiteSettings, { label: string }][];
    return [
        ...new Set(
            fields
                .filter(([key]) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
                .map(([key, field]) => SAID_AS[key] ?? field.label.toLowerCase()),
        ),
    ];
}

export function AdminLandingSitePage() {
    const { data, isLoading, error, refetch } = useLanding();

    if (isLoading) {
        return (
            <div className="flex flex-col gap-8" aria-busy="true">
                <span className="sr-only">Loading the landing site…</span>
                <div className="flex flex-col gap-3">
                    <Skeleton className="h-8 w-48" />
                    <Skeleton className="h-5 w-80 max-w-full" />
                </div>
                <Skeleton className="h-9 w-96 max-w-full" />
                <Skeleton className="h-72 w-full rounded-xl" />
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="flex flex-col gap-8">
                <PageHeader title="Landing site" />
                <ApiErrorDisplay what="The landing site" error={error} onRetry={() => void refetch()} />
            </div>
        );
    }

    return <SiteAdmin state={data} />;
}

function SiteAdmin({ state }: { state: LandingState }) {
    const navigate = useNavigate();
    const [tab, setTab] = useState<Tab>(() => TABS.find((t) => `#${t}` === window.location.hash) ?? 'pages');
    const settings = useSettingsDraft(state.site, (t) => changeTab(t));
    const { blocker } = useEditorLeaveGuard(settings.dirty);
    const [creating, setCreating] = useState(false);
    const homeUrl = publicUrl(state.site, '/');

    function changeTab(next: Tab) {
        setTab(next);
        // In the address too, so a reload (or a shared link) opens the same tab.
        navigate({ to: '/admin/content/landing', hash: next, replace: true });
    }

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Landing site"
                description={
                    homeUrl ? (
                        <>
                            Your public site, at{' '}
                            <a
                                href={homeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-foreground underline decoration-input underline-offset-4 transition hover:decoration-current"
                            >
                                {hostOf(homeUrl)}
                                <ExternalLink className="size-3.5" aria-hidden />
                            </a>
                        </>
                    ) : (
                        <>
                            Your public site.{' '}
                            <button
                                type="button"
                                onClick={() => changeTab('settings')}
                                className="font-medium text-foreground underline decoration-input underline-offset-4 transition hover:decoration-current"
                            >
                                Add its address
                            </button>{' '}
                            and every page gets a link to the live one.
                        </>
                    )
                }
                actions={
                    <>
                        <InboxButton />
                        {tab === 'pages' && (
                            <Button onClick={() => setCreating(true)}>
                                <Plus className="draw-line" />
                                New page
                            </Button>
                        )}
                    </>
                }
            />

            <Tabs value={tab} onValueChange={(v) => changeTab(v as Tab)}>
                <TabsList className="max-w-full justify-start overflow-x-auto">
                    <TabsTrigger value="pages">Pages</TabsTrigger>
                    <TabsTrigger value="design">Design</TabsTrigger>
                    <TabsTrigger value="navigation">Navigation</TabsTrigger>
                    <TabsTrigger value="settings">Settings</TabsTrigger>
                </TabsList>

                <TabsContent value="pages" className="mt-6">
                    <PagesTab state={state} />
                </TabsContent>

                <TabsContent value="design" className="mt-6">
                    {/* Previews render whole pages (with their own forms), so they stay outside the settings form. */}
                    <div className="flex flex-col gap-10">
                        <ThemePicker state={state} draft={settings.draft} />
                        <form onSubmit={settings.submit}>
                            <PageSection
                                split
                                className="first:border-t first:pt-8"
                                title="Brand"
                                description="Your mark and your colour. They follow you into every theme, and text on the colour stays readable by itself."
                            >
                                {settings.fields(['logo', 'favicon', 'logoIncludesName', 'brandColor'], {
                                    brandColor: themeAccent(state.site.theme),
                                })}
                            </PageSection>
                        </form>
                    </div>
                </TabsContent>

                <TabsContent value="navigation" className="mt-6">
                    {/* A whole page scaled to fit: too small to read on a phone, so it is left out there. */}
                    <figure className="mb-10 hidden flex-col gap-2.5 sm:flex">
                        <div className="max-h-80 overflow-y-auto rounded-xl border shadow-sm" aria-hidden>
                            <LandingPreview site={settings.draft} sections={[]} currentPath="/" />
                        </div>
                        <figcaption className="text-xs text-muted-foreground">
                            The top and the bottom of every page, as you type.
                        </figcaption>
                    </figure>
                    <form onSubmit={settings.submit} className="flex flex-col gap-10">
                        <PageSection
                            split
                            title="Header"
                            description="The links along the top, and one button for the thing you most want done."
                        >
                            {settings.fields(['nav', 'navCtaLabel', 'navCtaHref'])}
                        </PageSection>
                        <PageSection split title="Footer" description="Quieter links, and one last line.">
                            {settings.fields(['footerLinks', 'footerNote'])}
                        </PageSection>
                    </form>
                </TabsContent>

                <TabsContent value="settings" className="mt-6">
                    <form onSubmit={settings.submit} className="flex flex-col gap-10">
                        <PageSection
                            split
                            title="General"
                            description="What the site is called, what it says about itself, and where it lives."
                        >
                            {settings.fields(['name', 'tagline', 'siteUrl'])}
                        </PageSection>
                        <PageSection
                            title="Social image"
                            description="The picture people see when a page is shared in a post or a message. A page can have its own instead."
                        >
                            <ShareCardEditor
                                value={settings.draft.share}
                                onChange={(share) => settings.setDraft({ ...settings.draft, share })}
                                site={settings.draft}
                                defaults={{ heading: settings.draft.name, subtext: settings.draft.tagline }}
                                errors={settings.errors}
                                path="share."
                                layout="split"
                            />
                        </PageSection>
                        <PageSection
                            split
                            title="New messages"
                            description="Everything sent through your forms waits in the inbox. This also puts it in your mail."
                        >
                            {settings.fields(['leadEmail'])}
                        </PageSection>
                    </form>
                </TabsContent>
            </Tabs>

            <SaveBar
                show={settings.dirty}
                onDiscard={settings.discard}
                onSave={() => settings.submit()}
                saving={settings.saving}
            >
                <NotSaved changes={settings.changes} />
            </SaveBar>
            <UnsavedChangesDialog blocker={blocker} />
            <NewPageSheet open={creating} onOpenChange={setCreating} />
        </div>
    );
}

/**
 * The site-settings draft the Design, Navigation and Settings tabs share: edits survive switching
 * tabs, one save writes them all, and an invalid field takes you to its tab.
 */
function useSettingsDraft(site: SiteSettings, showTab: (tab: Tab) => void) {
    const queryClient = useQueryClient();
    const [edits, setDraft] = useState<SiteSettings>(site);
    const [errors, setErrors] = useState<FieldErrors>({});
    // The theme belongs to the theme picker, which saves at once: switching it keeps these edits.
    const draft = useMemo(() => ({ ...edits, theme: site.theme }), [edits, site.theme]);
    // The saved side only changes on save: serialise it once, not on every keystroke.
    const savedJson = useMemo(() => JSON.stringify(site), [site]);
    const dirty = JSON.stringify(draft) !== savedJson;
    const changes = useMemo(() => (dirty ? changedSettings(site, draft) : []), [dirty, site, draft]);

    const showErrors = (next: FieldErrors) => {
        setErrors(next);
        const first = Object.keys(next)[0]?.split('.')[0];
        showTab(first ? (TAB_OF[first] ?? 'settings') : 'settings');
    };

    const save = useMutation({
        mutationFn: async (next: SiteSettings) => {
            const { site: withImage, warning } = await withSiteShareImage(next);
            return { ...(await landingApi.saveSite(withImage)), warning };
        },
        onSuccess: ({ site: saved, warning }) => {
            queryClient.setQueryData<LandingState>(LANDING_QUERY_KEY, (old) => old && { ...old, site: saved });
            setDraft(saved);
            setErrors({});
            toast.success('Site settings saved', SAVE_NOTICE);
            if (warning) toast.warning(warning);
        },
        onError: (err) => {
            if (isApiError(err) && err.fieldErrors) showErrors(err.fieldErrors);
            toast.error(getErrorMessage(err), SAVE_NOTICE);
        },
    });

    const submit = (e?: FormEvent) => {
        e?.preventDefault();
        if (!dirty) return;
        const parsed = SiteSettingsSchema.safeParse(draft);
        if (!parsed.success) {
            showErrors(fieldErrors(parsed.error));
            toast.error('Some fields need another look.', SAVE_NOTICE);
            return;
        }
        save.mutate(parsed.data);
    };

    /** The settings form, limited to some fields; shares this draft and its errors. (A render
     *  function, not a component: a component made here would remount its inputs on every keystroke.) */
    const fields = (only: string[], placeholders?: Record<string, string>) => (
        <FieldsForm
            fields={SITE_FIELDS}
            value={draft}
            onChange={(next) => setDraft(next as SiteSettings)}
            errors={errors}
            only={only}
            placeholders={placeholders}
        />
    );

    return {
        draft,
        setDraft,
        errors,
        dirty,
        changes,
        saving: save.isPending,
        submit,
        discard: () => (setDraft(site), setErrors({})),
        fields,
    };
}

/** The way into the inbox, with how many entries are new. */
function InboxButton() {
    const unread = useLeads().data?.pages[0]?.unread ?? 0;
    return (
        <Button asChild variant="outline">
            <Link to="/admin/content/landing/leads">
                <Inbox className="draw-line" aria-hidden />
                Inbox
                {unread > 0 && <CountBadge aria-label={`${unread} new`}>{unread}</CountBadge>}
            </Link>
        </Button>
    );
}

// ── Design: theme ────────────────────────────────────────────────────────────

function ThemePicker({ state, draft: liveDraft }: { state: LandingState; draft: SiteSettings }) {
    // Three whole-page previews: let them trail the typing rather than block it.
    const draft = useDeferredValue(liveDraft);
    const queryClient = useQueryClient();
    const home = state.pages.find((p) => p.path === '/') ?? state.pages[0];
    const save = useMutation({
        // The social image is drawn in the theme's fonts, so it is re-rendered with the switch.
        mutationFn: async (theme: ThemeId) => {
            const { site, warning } = await withSiteShareImage({ ...state.site, theme });
            return { ...(await landingApi.saveSite(site)), warning };
        },
        onSuccess: ({ site, warning }) => {
            queryClient.setQueryData<LandingState>(LANDING_QUERY_KEY, (old) => old && { ...old, site });
            toast.success(`Theme changed to ${THEMES.find((t) => t.id === site.theme)?.label}`, SAVE_NOTICE);
            if (warning) toast.warning(warning);
        },
        onError: (err) => toast.error(getErrorMessage(err), SAVE_NOTICE),
    });
    const current = save.isPending ? save.variables : state.site.theme;
    // One switch at a time: the social image is drawn again with each
    const choose = (theme: string) => {
        if (!save.isPending) save.mutate(theme as ThemeId);
    };

    return (
        <section className="flex flex-col gap-5" aria-labelledby="landing-theme">
            <div className="flex flex-col gap-1">
                <h2 id="landing-theme" className="text-lg font-semibold leading-snug tracking-[-0.025em]">
                    Theme
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                    Your own home page, three ways. Point at one to read it to the end; pick it and the site changes at
                    once. The words stay as they are.
                </p>
            </div>
            <ChoiceTiles
                aria-labelledby="landing-theme"
                className="gap-x-5 lg:grid-cols-3"
                value={current}
                manual
                onValueChange={choose}
            >
                {THEMES.map((theme) => (
                    <div key={theme.id} className="group relative">
                        <ChoiceTile
                            value={theme.id}
                            className="w-full"
                            picture={<span className="block h-72" />}
                            title={theme.label}
                            description={theme.description}
                        />
                        {/* The preview is a whole page, with links and forms, so it cannot live inside the button: it lies
                            over the tile's empty frame, and the pointer goes through it. */}
                        <div
                            aria-hidden
                            inert
                            className="pointer-events-none absolute inset-x-px top-px h-72 overflow-hidden rounded-[calc(var(--radius)+3px)]"
                        >
                            {/* Under the pointer the page is read down to its foot, then comes back. */}
                            <div className="transition-transform duration-700 ease-theme group-focus-within:-translate-y-[calc(100%-18rem)] group-focus-within:duration-[7000ms] group-focus-within:ease-linear group-hover:-translate-y-[calc(100%-18rem)] group-hover:duration-[7000ms] group-hover:ease-linear motion-reduce:transform-none motion-reduce:transition-none">
                                <LandingPreview
                                    site={{ ...draft, theme: theme.id }}
                                    sections={home?.sections ?? []}
                                    currentPath="/"
                                />
                            </div>
                        </div>
                    </div>
                ))}
            </ChoiceTiles>
        </section>
    );
}

// ── Pages ────────────────────────────────────────────────────────────────────

/** The first sections of a page, small: enough to know it by sight. */
const THUMB_SECTIONS = 2;

function PagesTab({ state }: { state: LandingState }) {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const [deleting, setDeleting] = useState<LandingPageData | null>(null);
    const remove = useMutation({
        mutationFn: (id: string) => landingApi.deletePage(id),
        onSuccess: () => {
            toast.success('Page deleted');
            queryClient.invalidateQueries({ queryKey: LANDING_QUERY_KEY });
        },
        onError: (err) => toast.error(getErrorMessage(err)),
    });

    const openPage = (id: string) => navigate({ to: '/admin/content/landing/$pageId', params: { pageId: id } });

    return (
        <section aria-label="Pages">
            <div className="overflow-hidden rounded-xl border">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Page</TableHead>
                            <TableHead className="hidden text-right md:table-cell">Sections</TableHead>
                            <TableHead>State</TableHead>
                            <TableHead className="hidden lg:table-cell">Edited</TableHead>
                            <TableHead>
                                <span className="sr-only">Actions</span>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {state.pages.map((page) => {
                            const live = page.published ? publicUrl(state.site, page.path) : undefined;
                            return (
                                <TableRow key={page.id} interactive onClick={() => openPage(page.id)}>
                                    <TableCell className="max-w-0 w-full py-3">
                                        <div className="flex min-w-0 items-center gap-4">
                                            <div
                                                aria-hidden
                                                className="hidden h-16 w-26 shrink-0 overflow-hidden rounded-md border bg-muted sm:block"
                                            >
                                                <LandingPreview
                                                    site={state.site}
                                                    sections={page.sections.slice(0, THUMB_SECTIONS)}
                                                    currentPath={page.path}
                                                    title={page.title}
                                                />
                                            </div>
                                            <div className="min-w-0">
                                                <Link
                                                    to="/admin/content/landing/$pageId"
                                                    params={{ pageId: page.id }}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="block truncate font-medium text-foreground"
                                                >
                                                    {page.title}
                                                </Link>
                                                <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                                                    {page.path}
                                                </p>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                                        {page.sections.length}
                                    </TableCell>
                                    <TableCell className="text-muted-foreground">
                                        {page.published ? 'Published' : <StatusChip tone="neutral">Draft</StatusChip>}
                                    </TableCell>
                                    <TableCell className="hidden whitespace-nowrap text-muted-foreground lg:table-cell">
                                        <RelativeTime value={page.updatedAt} fallback="Not yet" />
                                    </TableCell>
                                    <TableCell onClick={(e) => e.stopPropagation()} className="cursor-default">
                                        <div className="flex justify-end gap-0.5">
                                            {live && (
                                                <Button asChild variant="ghost" size="icon-sm">
                                                    <a
                                                        href={live}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        aria-label={`View ${page.title} on the site`}
                                                    >
                                                        <ExternalLink className="draw-line" />
                                                    </a>
                                                </Button>
                                            )}
                                            {page.path !== '/' && (
                                                <Button
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    className="hover:text-destructive-text"
                                                    onClick={() => setDeleting(page)}
                                                    aria-label={`Delete ${page.title}`}
                                                >
                                                    <Trash2 className="draw-line" />
                                                </Button>
                                            )}
                                        </div>
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete “${deleting?.title}”?`}
                description={`The page, its sections and its social image go for good, and links to ${deleting?.path} stop working.`}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete page"
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting.id);
                    setDeleting(null);
                }}
            />
        </section>
    );
}

function NewPageSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const [title, setTitle] = useState('');
    const [path, setPath] = useState('');
    const [pathEdited, setPathEdited] = useState(false);
    const [errors, setErrors] = useState<FieldErrors>({});
    const create = useMutation({
        mutationFn: () => landingApi.createPage({ title, path }),
        onSuccess: async ({ page }) => {
            await queryClient.invalidateQueries({ queryKey: LANDING_QUERY_KEY });
            onOpenChange(false);
            navigate({ to: '/admin/content/landing/$pageId', params: { pageId: page.id } });
        },
        onError: (err) => isApiError(err) && err.fieldErrors && setErrors(err.fieldErrors),
    });
    const forget = create.reset;
    useEffect(() => {
        if (!open) return;
        setTitle('');
        setPath('');
        setPathEdited(false);
        setErrors({});
        forget();
    }, [open, forget]);
    const problem = create.error && !Object.keys(errors).length ? getErrorMessage(create.error) : null;

    const submit = (e: FormEvent) => {
        e.preventDefault();
        setErrors({});
        create.mutate();
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent>
                <form onSubmit={submit} className="flex min-h-full flex-col gap-6">
                    <SheetHeader>
                        <SheetTitle>New page</SheetTitle>
                        <SheetDescription>
                            It starts empty, as a draft only you and people with a preview link can see.
                        </SheetDescription>
                    </SheetHeader>
                    <Field className="gap-2" data-invalid={errors.title ? true : undefined}>
                        <FieldLabel htmlFor="new-page-title">Title</FieldLabel>
                        <Input
                            id="new-page-title"
                            autoFocus
                            placeholder="Pricing"
                            value={title}
                            aria-invalid={errors.title ? true : undefined}
                            onChange={(e) => {
                                setTitle(e.target.value);
                                if (!pathEdited) setPath(slugPath(e.target.value));
                            }}
                        />
                        {errors.title && <FieldError>{errors.title[0]}</FieldError>}
                    </Field>
                    <Field className="gap-2" data-invalid={errors.path ? true : undefined}>
                        <FieldLabel htmlFor="new-page-path">Path</FieldLabel>
                        <Input
                            id="new-page-path"
                            className="font-mono text-sm"
                            value={path}
                            placeholder="/pricing"
                            aria-invalid={errors.path ? true : undefined}
                            onChange={(e) => {
                                setPath(e.target.value);
                                setPathEdited(true);
                            }}
                        />
                        {errors.path ? (
                            <FieldError>{errors.path[0]}</FieldError>
                        ) : (
                            <FieldDescription>Written from the title until you change it.</FieldDescription>
                        )}
                    </Field>
                    {problem && (
                        <Alert variant="destructive">
                            <AlertDescription>{problem}</AlertDescription>
                        </Alert>
                    )}
                    <SheetFooter>
                        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={!title.trim()} loading={create.isPending}>
                            Create page
                        </Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}
