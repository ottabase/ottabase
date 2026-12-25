/**
 * What the blog looks like, which languages it speaks, and what is plugged into it. Everything here takes effect as it is
 * changed, except the languages, which are saved together.
 */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import type { PaginatedResponse } from '@/lib/api-types';
import { useBlogStudio } from '@/ottabase/blog/studio';
import { getTheme, type BlogLanguageConfig, type StudioPluginState, type StudioThemeState } from '@ottabase/ottablog';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    Button,
    ChoiceTile,
    ChoiceTiles,
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Input,
    NumberInput,
    PageSection,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Skeleton,
    Switch,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { Check, SlidersHorizontal } from 'lucide-react';
import { useCallback, useState } from 'react';
import { BlogHeader } from './BlogAdminNav';
import { BlogLanguageSettingsCard } from './BlogLanguageSettingsCard';
import { ThemePreview, type ThemePreviewProps } from './ThemePreview';

const SETTINGS_ENTITY = 'blog_settings' as const;

/** The newest post with a picture stands in the theme previews, so they show this blog and not a stock one. */
const PREVIEW_POST_QUERY = new URLSearchParams({
    page: '1',
    perPage: '12',
    orderBy: 'publishedAt',
    orderDirection: 'desc',
    where: JSON.stringify({ status: 'published', contentType: 'blog' }),
}).toString();

const POSITIONS = [
    { value: 'beginning', label: 'At the start' },
    { value: 'end', label: 'At the end' },
    { value: 'random', label: 'Somewhere in it' },
] as const;

interface StudioStateResponse {
    activeThemeId: string | null;
    themes: StudioThemeState[];
    plugins: StudioPluginState[];
    languageConfig: BlogLanguageConfig;
}

/** POST /api/blog/seed-demo — create-only, so `existing` lists slugs it skipped. */
interface DemoSeedResponse {
    created: Array<{ id: string; slug: string; contentType: string }>;
    existing: string[];
    total: number;
}

/** Content Injector plugin config form shape (enable/disable is on the plugin row, not in config modal) */
interface ContentInjectorConfigForm {
    content: string;
    position: 'beginning' | 'end' | 'random';
    contentTypes: string;
    priority: number;
}

const defaultContentInjectorForm: ContentInjectorConfigForm = {
    content: '',
    position: 'end',
    contentTypes: '',
    priority: 10,
};

function pluginConfigToForm(config: Record<string, unknown> | null): ContentInjectorConfigForm {
    if (!config) return defaultContentInjectorForm;
    const ct = config.contentTypes as string[] | undefined;
    return {
        content: (config.content as string) ?? '',
        position: (config.position as 'beginning' | 'end' | 'random') ?? 'end',
        contentTypes: Array.isArray(ct) ? ct.join(', ') : '',
        priority: (config.priority as number) ?? 10,
    };
}

function formToPluginConfig(form: ContentInjectorConfigForm): Record<string, unknown> {
    return {
        content: form.content,
        position: form.position,
        contentTypes: form.contentTypes
            ? form.contentTypes
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
            : [],
        priority: form.priority,
    };
}

export function AdminBlogSettingsPage() {
    useBlogStudio();
    const {
        data: state,
        isLoading,
        error,
        refetch,
    } = useApiQuery<StudioStateResponse>({
        entity: SETTINGS_ENTITY,
        queryKey: ['state'],
        endpoint: '/api/blog/studio/state?full=1',
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });
    const [alertDialog, setAlertDialog] = useState<{ open: boolean; title: string; message: string }>({
        open: false,
        title: '',
        message: '',
    });
    const [configModal, setConfigModal] = useState<{ open: boolean; plugin: StudioPluginState | null }>({
        open: false,
        plugin: null,
    });
    const [configForm, setConfigForm] = useState<ContentInjectorConfigForm>(defaultContentInjectorForm);
    const [savingConfig, setSavingConfig] = useState(false);

    const activateThemeMutation = useApiMutation<unknown, { themeId: string }>({
        endpoint: '/api/blog/studio/theme/activate',
        method: 'POST',
        invalidateEntities: [SETTINGS_ENTITY],
        mutationOptions: {
            onError: () =>
                setAlertDialog({
                    open: true,
                    title: 'The theme was not changed',
                    message: 'The blog looks as it did. Try again in a moment.',
                }),
        },
    });

    const setPluginEnabledMutation = useApiMutation<unknown, { pluginId: string; enabled: boolean }>({
        endpoint: '/api/blog/studio/plugin/enable',
        method: 'POST',
        invalidateEntities: [SETTINGS_ENTITY],
        mutationOptions: {
            onError: () =>
                setAlertDialog({
                    open: true,
                    title: 'The plugin was not changed',
                    message: 'It is as it was. Try again in a moment.',
                }),
        },
    });

    // Demo seeding is a platform-owner setup step: it writes sample posts into the
    // app's own content. The server gate (system-scoped platform:admin) is
    // authoritative; this only hides a card the caller could not act on.
    const { user } = useSession();
    const canSeedDemo = isPlatformAdmin(user);
    const [demoSeedResult, setDemoSeedResult] = useState<DemoSeedResponse | null>(null);

    const seedDemoMutation = useApiMutation<DemoSeedResponse, Record<string, never>>({
        endpoint: '/api/blog/seed-demo',
        method: 'POST',
        // Refresh the content list behind us so the seeded posts show up there.
        invalidateEntities: ['posts'],
        mutationOptions: {
            onSuccess: (result) => setDemoSeedResult(result),
            onError: () => {
                setDemoSeedResult(null);
                setAlertDialog({
                    open: true,
                    title: 'No posts were added',
                    message: 'Only the platform owner can add the sample posts. Check your access and try again.',
                });
            },
        },
    });

    const savePluginConfigMutation = useApiMutation<unknown, { pluginId: string; config: Record<string, unknown> }>({
        endpoint: '/api/blog/studio/plugin/config',
        method: 'POST',
        invalidateEntities: [SETTINGS_ENTITY],
        mutationOptions: {
            onSuccess: () => closeConfigModal(),
            onError: () =>
                setAlertDialog({
                    open: true,
                    title: 'The plugin settings were not saved',
                    message: 'Your changes are still in the form. Try again in a moment.',
                }),
        },
    });

    const activateTheme = useCallback(
        (themeId: string) => activateThemeMutation.mutate({ themeId }),
        [activateThemeMutation],
    );

    // The blog changes as a theme is picked: one switch at a time
    const choose = (themeId: string) => {
        if (!activateThemeMutation.isPending) activateTheme(themeId);
    };

    const setPluginEnabled = useCallback(
        (pluginId: string, enabled: boolean) => setPluginEnabledMutation.mutate({ pluginId, enabled }),
        [setPluginEnabledMutation],
    );

    const openConfigModal = useCallback((plugin: StudioPluginState) => {
        setConfigModal({ open: true, plugin });
        setConfigForm(
            plugin.pluginId === 'content-injector-plugin'
                ? pluginConfigToForm(plugin.config as Record<string, unknown> | null)
                : defaultContentInjectorForm,
        );
    }, []);

    const closeConfigModal = useCallback(() => {
        setConfigModal({ open: false, plugin: null });
        setSavingConfig(false);
    }, []);

    const savePluginConfig = useCallback(() => {
        const plugin = configModal.plugin;
        if (!plugin) return;
        setSavingConfig(true);
        const config =
            plugin.pluginId === 'content-injector-plugin'
                ? formToPluginConfig(configForm)
                : ((configModal.plugin?.config as Record<string, unknown>) ?? {});
        savePluginConfigMutation.mutate(
            { pluginId: plugin.pluginId, config },
            { onSettled: () => setSavingConfig(false) },
        );
    }, [configModal.plugin, configForm, savePluginConfigMutation]);

    const { data: recent } = useApiQuery<PaginatedResponse<NonNullable<ThemePreviewProps['post']>>>({
        entity: 'posts',
        queryKey: ['list', 'theme-preview'],
        endpoint: `/api/ottaorm/posts?${PREVIEW_POST_QUERY}`,
        // Without it the previews show a stock post: nothing to tell anyone about
        queryOptions: { staleTime: 5 * 60_000, meta: { errorPresentation: 'inline' } },
    });
    const previewPost = Array.isArray(recent?.data) ? (recent.data.find((post) => post.heroImage) ?? null) : null;

    const head = (
        <BlogHeader
            title="Blog settings"
            description="How the blog looks, what it speaks and what is plugged into it."
        />
    );

    if (error && !state) {
        return (
            <div className="flex flex-col gap-8">
                {head}
                <ApiErrorDisplay what="The blog’s settings" error={error} onRetry={() => void refetch()} />
            </div>
        );
    }

    if (!state || isLoading) {
        return (
            <div className="flex flex-col gap-8" aria-busy="true">
                {head}
                <span className="sr-only">Loading the settings</span>
                <div className="grid gap-6 sm:grid-cols-2">
                    <Skeleton className="aspect-[4/3] rounded-xl" />
                    <Skeleton className="aspect-[4/3] rounded-xl" />
                </div>
            </div>
        );
    }

    const languageConfig = state.languageConfig ?? {
        defaultLanguage: 'en',
        supportedLanguages: [{ code: 'en', name: 'English', nativeName: 'English' }],
        fallbackToDefault: true,
    };
    const changingTheme = activateThemeMutation.isPending ? activateThemeMutation.variables?.themeId : null;
    const changingPlugin = setPluginEnabledMutation.isPending ? setPluginEnabledMutation.variables?.pluginId : null;
    const plugin = configModal.plugin;

    return (
        <div className="flex flex-col gap-8">
            {head}

            {state.themes.length > 0 && (
                <section aria-labelledby="look-title">
                    <h2 id="look-title" className="sr-only">
                        Theme
                    </h2>
                    <ChoiceTiles
                        aria-label="Theme"
                        className="gap-x-6 sm:grid-cols-2"
                        value={changingTheme ?? state.themes.find((theme) => theme.isActive)?.themeId ?? ''}
                        manual
                        onValueChange={choose}
                    >
                        {state.themes.map((theme) => {
                            const about = getTheme(theme.themeId)?.metadata;
                            return (
                                <ChoiceTile
                                    key={theme.id}
                                    value={theme.themeId}
                                    picture={<ThemePreview theme={theme} post={previewPost} className="aspect-[4/3]" />}
                                    title={about?.name ?? theme.name}
                                    description={about?.description ?? theme.description}
                                />
                            );
                        })}
                    </ChoiceTiles>
                </section>
            )}

            <BlogLanguageSettingsCard config={languageConfig} />

            <PageSection
                split
                title="Plugins"
                description="Small pieces of code that add something to every post. Your app registers them."
            >
                {state.plugins.length > 0 ? (
                    <ul className="divide-y border-y">
                        {state.plugins.map((item) => (
                            <li key={item.id} className="flex items-center gap-3 py-4">
                                <div className="min-w-0 flex-1">
                                    <p id={`plugin-${item.id}`} className="font-medium">
                                        {item.name.replace(/ plugin$/i, '')}
                                    </p>
                                    {item.description && (
                                        <p className="text-sm leading-relaxed text-muted-foreground">
                                            {item.description}
                                        </p>
                                    )}
                                </div>
                                {item.pluginId === 'content-injector-plugin' && (
                                    <Button variant="ghost" size="sm" onClick={() => openConfigModal(item)}>
                                        <SlidersHorizontal className="draw-line" />
                                        Set up
                                    </Button>
                                )}
                                <Switch
                                    aria-labelledby={`plugin-${item.id}`}
                                    checked={changingPlugin === item.pluginId ? !item.enabled : item.enabled}
                                    disabled={setPluginEnabledMutation.isPending}
                                    onCheckedChange={(enabled) => setPluginEnabled(item.pluginId, enabled)}
                                />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-sm text-muted-foreground">None are registered.</p>
                )}
            </PageSection>

            {canSeedDemo ? (
                <PageSection
                    split
                    title="Sample posts"
                    description="Something real to look at on a new install. The kitchensink uses every block, the quickest way to check a theme."
                >
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                        <Button
                            variant="outline"
                            onClick={() => seedDemoMutation.mutate({})}
                            loading={seedDemoMutation.isPending}
                        >
                            Add the sample posts
                        </Button>
                        <p role="status" className="text-sm text-muted-foreground">
                            {demoSeedResult ? (
                                <span className="inline-flex items-center gap-1.5">
                                    <Check aria-hidden="true" className="draw-in size-4 text-success-text" />
                                    {demoSeedResult.created.length > 0
                                        ? `Added ${demoSeedResult.created.length} of ${demoSeedResult.total}`
                                        : 'They were all here already'}
                                </span>
                            ) : (
                                'Your own posts are never overwritten.'
                            )}
                        </p>
                    </div>
                </PageSection>
            ) : null}

            <AlertDialog open={alertDialog.open} onOpenChange={(open) => setAlertDialog((d) => ({ ...d, open }))}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{alertDialog.title}</AlertDialogTitle>
                        <AlertDialogDescription>{alertDialog.message}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction>OK</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Sheet open={configModal.open} onOpenChange={(open) => !open && closeConfigModal()}>
                <SheetContent>
                    <form
                        className="flex min-h-full flex-col gap-6"
                        onSubmit={(event) => {
                            event.preventDefault();
                            savePluginConfig();
                        }}
                    >
                        <SheetHeader>
                            <SheetTitle>{plugin?.name.replace(/ plugin$/i, '') ?? 'Plugin'}</SheetTitle>
                            <SheetDescription>{plugin?.description ?? 'What it adds, and where.'}</SheetDescription>
                        </SheetHeader>
                        <FieldGroup>
                            <Field>
                                <FieldLabel htmlFor="config-content">What to add</FieldLabel>
                                <Textarea
                                    id="config-content"
                                    value={configForm.content}
                                    onChange={(event) =>
                                        setConfigForm((form) => ({ ...form, content: event.target.value }))
                                    }
                                    rows={6}
                                    spellCheck={false}
                                    className="font-mono text-[0.8125rem]"
                                    placeholder="<p>Liked this? There is more every Friday.</p>"
                                />
                                <FieldDescription>Text or HTML.</FieldDescription>
                            </Field>
                            <Field>
                                <FieldLabel id="config-position">Where</FieldLabel>
                                <ToggleGroup
                                    type="single"
                                    aria-labelledby="config-position"
                                    value={configForm.position}
                                    onValueChange={(position) =>
                                        position &&
                                        setConfigForm((form) => ({
                                            ...form,
                                            position: position as ContentInjectorConfigForm['position'],
                                        }))
                                    }
                                >
                                    {POSITIONS.map(({ value, label }) => (
                                        <ToggleGroupItem key={value} value={value}>
                                            {label}
                                        </ToggleGroupItem>
                                    ))}
                                </ToggleGroup>
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="config-content-types">In which kinds of post</FieldLabel>
                                <Input
                                    id="config-content-types"
                                    value={configForm.contentTypes}
                                    onChange={(event) =>
                                        setConfigForm((form) => ({ ...form, contentTypes: event.target.value }))
                                    }
                                    placeholder="blog, changelog, docs"
                                />
                                <FieldDescription>Separated by commas. Empty means all of them.</FieldDescription>
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="config-priority">Priority</FieldLabel>
                                <NumberInput
                                    id="config-priority"
                                    value={configForm.priority}
                                    onChange={(value) => setConfigForm((form) => ({ ...form, priority: value || 10 }))}
                                />
                                <FieldDescription>
                                    When two plugins add to the same place, the lower goes first.
                                </FieldDescription>
                            </Field>
                        </FieldGroup>
                        <SheetFooter>
                            <Button type="button" variant="ghost" onClick={closeConfigModal}>
                                Cancel
                            </Button>
                            <Button type="submit" loading={savingConfig}>
                                Save changes
                            </Button>
                        </SheetFooter>
                    </form>
                </SheetContent>
            </Sheet>
        </div>
    );
}
