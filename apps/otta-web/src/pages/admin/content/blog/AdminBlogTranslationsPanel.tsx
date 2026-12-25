/**
 * Writing a post in another language: the same page as the original, with its own title, address, text, summary and
 * status. What the languages share (cover, topics, series) stays in the details panel beside it.
 */
import { SAID_HERE } from '@/components/editor/reasonOf';
import { AddressField, PublishFields } from '@/components/editor/EditorFields';
import {
    DetailSection,
    TitleField,
    useSaveShortcut,
    type SaveStatus,
    focusText,
    LeadField,
} from '@/components/editor/EditorFrame';
import {
    type BlogLanguageConfig,
    type ContentType,
    type HeroImage,
    type PhotoJournalItem,
    type PostStatus,
    type SeoMeta,
} from '@ottabase/ottablog';
import { useOttaEditor, type OutputData } from '@ottabase/ottaeditor';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    BrandScope,
    Button,
    cn,
    ConfirmDialog,
    Field,
    FieldLabel,
    NativeSelect,
    NativeSelectOption,
    Skeleton,
    Textarea,
} from '@ottabase/ui';
import { ExternalLink, Save, Trash2 } from 'lucide-react';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { getPublicContentPath } from './blogAdminPaths';
import { fromLocalInput, toLocalInput } from './dateInputs';
import { PostStatusChip } from './postKind';
import { readerType } from './readerType';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

interface BasePost {
    id: string;
    language: string;
    title: string;
    slug: string;
    excerpt: string | null;
    content: OutputData | null;
    contentType: ContentType;
    blurbText?: string | null;
    photoNote?: string | null;
    photoAlbum?: PhotoJournalItem[] | null;
    heroImage?: HeroImage | null;
    seoMeta?: SeoMeta | null;
    footnotes?: OutputData | null;
    status: PostStatus;
}

interface Translation {
    id: string;
    postId: string;
    language: string;
    title: string;
    slug: string;
    excerpt: string | null;
    content: OutputData | null;
    blurbText: string | null;
    photoNote: string | null;
    status: PostStatus;
    publishAt: number | null;
    publishedAt: number | null;
    updatedAt: number;
}

interface TranslationSummary {
    id: string;
    postId: string;
    language: string;
    title: string;
    slug: string;
    status: PostStatus;
    publishAt: number | null;
    publishedAt: number | null;
    updatedAt: number;
}

interface TranslationResponse {
    baseLanguage: string;
    languageConfig: BlogLanguageConfig;
    translations: TranslationSummary[];
}

interface TranslationDetailResponse extends Omit<TranslationResponse, 'translations'> {
    translations: Translation[];
}

interface Props {
    postId: string;
    basePost: BasePost;
    selectedLanguage?: string;
    onDirtyChange?: (dirty: boolean) => void;
    actionsTarget?: HTMLElement | null;
    /**
     * Set when this person may not publish (see useCanPublishBlogPosts): live statuses are not
     * offered, except the one a translation already has, and this note says who publishes.
     */
    publishNote?: string;
    /** Where the translation's own status goes: the details panel. Without one it sits under the text. */
    detailsTarget?: HTMLElement | null;
    /** Saved, unsaved, saving or failed, for the bar. */
    onSaveStatusChange?: (status: SaveStatus) => void;
}

interface TranslationFormValues {
    title: string;
    slug: string;
    excerpt: string;
    status: PostStatus;
    publishAt: string;
    blurbText: string;
    photoNote: string;
}

function translationSlugSuffix(slug: string, prefix: string, language: string): string {
    if (slug.startsWith(prefix)) return slug.slice(prefix.length);
    return language.toLowerCase();
}

function TranslationEditor({
    postId,
    basePost,
    language,
    existing,
    onDirtyChange,
    languageLabel,
    actionsTarget,
    detailsTarget,
    onSaveStatusChange,
    publishNote,
}: {
    postId: string;
    basePost: BasePost;
    language: string;
    existing?: Translation;
    onDirtyChange: (dirty: boolean) => void;
    languageLabel?: string;
    actionsTarget?: HTMLElement | null;
    detailsTarget?: HTMLElement | null;
    onSaveStatusChange?: (status: SaveStatus) => void;
    publishNote?: string;
}) {
    const canPublish = !publishNote;
    const languageName = languageLabel ?? language;
    const slugPrefix = `${basePost.slug}-`;
    const initialValues = useMemo<TranslationFormValues>(
        () => ({
            title: existing?.title ?? basePost.title,
            slug: existing?.slug ?? `${basePost.slug}-${language.toLowerCase()}`,
            excerpt: existing?.excerpt ?? basePost.excerpt ?? '',
            status: existing?.status ?? 'draft',
            publishAt: toLocalInput(existing?.publishAt),
            blurbText: existing?.blurbText ?? basePost.blurbText ?? '',
            photoNote: existing?.photoNote ?? basePost.photoNote ?? '',
        }),
        [
            basePost.blurbText,
            basePost.excerpt,
            basePost.photoNote,
            basePost.slug,
            basePost.title,
            existing?.blurbText,
            existing?.excerpt,
            existing?.publishAt,
            existing?.photoNote,
            existing?.slug,
            existing?.status,
            existing?.title,
            language,
        ],
    );
    const initialSlugSuffix = useMemo(
        () => translationSlugSuffix(initialValues.slug, slugPrefix, language),
        [initialValues.slug, language, slugPrefix],
    );
    const [title, setTitle] = useState(initialValues.title);
    const [slugSuffix, setSlugSuffix] = useState(initialSlugSuffix);
    const [excerpt, setExcerpt] = useState(initialValues.excerpt);
    const [status, setStatus] = useState<PostStatus>(initialValues.status);
    const [publishAt, setPublishAt] = useState(initialValues.publishAt);
    const [blurbText, setBlurbText] = useState(initialValues.blurbText);
    const [photoNote, setPhotoNote] = useState(initialValues.photoNote);
    const [savedValues, setSavedValues] = useState(initialValues);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Reading the editor clears its "unsaved" flag, so a save that then fails has to be remembered here
    const [saveFailed, setSaveFailed] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const editor = useOttaEditor({
        defaultPlugins: 'all',
        placeholder: `Write it in ${languageName}`,
        minHeight: 300,
        data: existing?.content ?? basePost.content ?? undefined,
    });
    const saveMutation = useApiMutation<Translation, Record<string, unknown>>({
        endpoint: existing
            ? `/api/blog/posts/${postId}/translations/${encodeURIComponent(language)}`
            : `/api/blog/posts/${postId}/translations`,
        method: existing ? 'PATCH' : 'POST',
        invalidateEntities: ['blog_translations', 'blog_translation_detail'],
        mutationOptions: SAID_HERE,
    });
    const deleteMutation = useApiMutation<unknown, Record<string, never>>({
        endpoint: `/api/blog/posts/${postId}/translations/${encodeURIComponent(language)}`,
        method: 'DELETE',
        invalidateEntities: ['blog_translations', 'blog_translation_detail'],
        mutationOptions: SAID_HERE,
    });

    useEffect(() => {
        setTitle(initialValues.title);
        setSlugSuffix(initialSlugSuffix);
        setExcerpt(initialValues.excerpt);
        setStatus(initialValues.status);
        setPublishAt(initialValues.publishAt);
        setBlurbText(initialValues.blurbText);
        setPhotoNote(initialValues.photoNote);
        setSavedValues(initialValues);
    }, [initialSlugSuffix, initialValues]);

    const slug = `${slugPrefix}${slugSuffix.trim()}`;

    const currentValues = useMemo<TranslationFormValues>(
        () => ({ title, slug, excerpt, status, publishAt, blurbText, photoNote }),
        [blurbText, excerpt, photoNote, publishAt, slug, status, title],
    );
    const isDirty =
        saveFailed ||
        editor.hasUnsavedChanges ||
        (Object.keys(currentValues) as Array<keyof TranslationFormValues>).some(
            (key) => currentValues[key] !== savedValues[key],
        );

    useEffect(() => {
        onDirtyChange(isDirty);
    }, [isDirty, onDirtyChange]);

    const saveStatus: SaveStatus = isSaving
        ? 'saving'
        : saveFailed
          ? 'failed'
          : isDirty
            ? 'dirty'
            : existing || savedValues !== initialValues
              ? 'saved'
              : 'new';
    useEffect(() => {
        onSaveStatusChange?.(saveStatus);
    }, [saveStatus, onSaveStatusChange]);

    const save = async () => {
        setError(null);
        setIsSaving(true);
        try {
            const content = await editor.save();
            await saveMutation.mutateAsync({
                language,
                title,
                slug,
                excerpt: excerpt || null,
                content,
                status,
                publishAt: fromLocalInput(publishAt),
                blurbText: blurbText || null,
                photoNote: photoNote || null,
            });
            setSavedValues(currentValues);
            setSaveFailed(false);
        } catch (cause) {
            setSaveFailed(true);
            setError(cause instanceof Error ? cause.message : 'The translation was not saved. Try again in a moment.');
        } finally {
            setIsSaving(false);
        }
    };
    const confirmRemove = async () => {
        if (!existing) return;
        setDeleteDialogOpen(false);
        setError(null);
        try {
            await deleteMutation.mutateAsync({});
        } catch (cause) {
            setError(
                cause instanceof Error ? cause.message : 'The translation was not deleted. Try again in a moment.',
            );
        }
    };

    const reader = readerType();
    const canSave = !isSaving && isDirty && Boolean(title.trim()) && Boolean(slugSuffix.trim());
    useSaveShortcut(() => void save(), canSave);

    const saveAction = (
        <Button type="button" onClick={save} disabled={!canSave} title="Ctrl+S">
            <Save className="draw-line max-sm:hidden" />
            Save translation
        </Button>
    );
    const settings = (
        <DetailSection title={`${languageName} version`}>
            <PublishFields
                status={status}
                onStatusChange={setStatus}
                statusLabel="Translation status"
                canPublish={canPublish}
                storedStatus={existing?.status}
                publishAt={publishAt}
                onPublishAtChange={setPublishAt}
                note={publishNote}
            />
            {existing && (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="-ml-3 w-fit text-destructive-text hover:text-destructive-text"
                    onClick={() => setDeleteDialogOpen(true)}
                    disabled={deleteMutation.isPending}
                >
                    <Trash2 className="draw-line" />
                    Delete translation
                </Button>
            )}
        </DetailSection>
    );

    return (
        <BrandScope name="blog" className={reader.page}>
            <div className={reader.words}>
                {actionsTarget &&
                    createPortal(
                        <>
                            <PostStatusChip status={status} className="max-sm:hidden" />
                            {existing?.status === 'published' && basePost.status === 'published' && (
                                <Button variant="ghost" size="icon-sm" asChild>
                                    <a
                                        href={sanitizeUrl(
                                            `${getPublicContentPath(basePost.slug, basePost.contentType)}?lang=${encodeURIComponent(language)}`,
                                        )}
                                        target="_blank"
                                        rel="noreferrer"
                                        aria-label="View translation"
                                    >
                                        <ExternalLink className="draw-line" />
                                    </a>
                                </Button>
                            )}
                            {saveAction}
                        </>,
                        actionsTarget,
                    )}
                <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                    {existing ? `Edit ${languageName} translation` : `Add ${languageName} translation`}
                </h2>
                <TitleField
                    value={title}
                    onValueChange={setTitle}
                    className={reader.title}
                    onDone={() => focusText(editor.editorRef.current)}
                />
                <LeadField
                    id="translation-excerpt"
                    aria-label="Summary"
                    value={excerpt}
                    onChange={(event) => setExcerpt(event.target.value)}
                    placeholder="A summary, or let the first lines stand in"
                    className={cn(reader.lead, 'mt-5')}
                />
                <div className="mt-6">
                    <AddressField
                        label="Translation slug suffix"
                        prefix={`${getPublicContentPath(basePost.slug, basePost.contentType)}-`}
                        value={slugSuffix}
                        onChange={setSlugSuffix}
                        status="idle"
                        error={slugSuffix.trim() ? null : 'Add an ending, such as the language code.'}
                    />
                </div>
                {(basePost.contentType === 'blurb' || basePost.blurbText) && (
                    <Field className="mt-6">
                        <FieldLabel htmlFor="translation-blurb">The thought</FieldLabel>
                        <Textarea
                            id="translation-blurb"
                            value={blurbText}
                            onChange={(event) => setBlurbText(event.target.value)}
                            rows={3}
                        />
                    </Field>
                )}
                {(basePost.contentType === 'photo' || basePost.photoNote) && (
                    <Field className="mt-6">
                        <FieldLabel htmlFor="translation-photo-note">Field note</FieldLabel>
                        <Textarea
                            id="translation-photo-note"
                            value={photoNote}
                            onChange={(event) => setPhotoNote(event.target.value)}
                            rows={3}
                        />
                    </Field>
                )}
                {error && (
                    <Alert variant="destructive" className="mt-6">
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                )}
                <div
                    ref={editor.editorRef}
                    onClick={(event) => {
                        if (event.target === event.currentTarget) focusText(event.currentTarget, 'last');
                    }}
                    className={cn(reader.canvas, 'mt-8 min-h-[40vh] cursor-text min-[651px]:-ml-14')}
                />
                {detailsTarget ? createPortal(settings, detailsTarget) : settings}
                {!actionsTarget && <div className="flex justify-end">{saveAction}</div>}
            </div>
            <ConfirmDialog
                open={deleteDialogOpen}
                onOpenChange={(open) => !open && setDeleteDialogOpen(false)}
                title={`Delete the ${languageName} translation?`}
                description="Readers who chose this language get the original instead. This cannot be undone."
                tone="destructive"
                primaryActionText="Delete translation"
                secondaryActionText="Cancel"
                onConfirm={() => void confirmRemove()}
                onCancel={() => setDeleteDialogOpen(false)}
                confirmProps={{ disabled: deleteMutation.isPending }}
                cancelProps={{ disabled: deleteMutation.isPending }}
            />
        </BrandScope>
    );
}

export function AdminBlogTranslationsPanel({
    postId,
    basePost,
    selectedLanguage,
    onDirtyChange,
    actionsTarget,
    detailsTarget,
    onSaveStatusChange,
    publishNote,
}: Props) {
    // Saving shared settings must not reinitialize an in-progress translation from the refreshed original.
    const [sourcePost] = useState(basePost);
    const { data, isLoading, isError } = useApiQuery<TranslationResponse>({
        entity: 'blog_translations',
        queryKey: [postId],
        endpoint: `/api/blog/posts/${postId}/translations`,
    });
    const [localLanguage, setLanguage] = useState<string | null>(null);
    const language = selectedLanguage ?? localLanguage;
    const [translationDirty, setTranslationDirty] = useState(false);
    const [pendingLanguage, setPendingLanguage] = useState<string | null>(null);
    useEffect(() => {
        onDirtyChange?.(translationDirty);
    }, [translationDirty, onDirtyChange]);
    const languages = useMemo(
        () =>
            (data?.languageConfig.supportedLanguages ?? []).filter(
                (item) => item.code !== (data?.baseLanguage ?? basePost.language),
            ),
        [data, basePost.language],
    );
    const existingSummary = data?.translations.find((item) => item.language === language);
    const {
        data: selectedTranslationData,
        isLoading: isLoadingSelectedTranslation,
        isError: isSelectedTranslationError,
    } = useApiQuery<TranslationDetailResponse>({
        entity: 'blog_translation_detail',
        queryKey: [postId, language ?? ''],
        endpoint: `/api/blog/posts/${postId}/translations?language=${encodeURIComponent(language ?? '')}`,
        queryOptions: { enabled: Boolean(language && existingSummary) },
    });
    const existing = selectedTranslationData?.translations[0];
    const isLoadingExistingTranslation = Boolean(
        existingSummary && !isSelectedTranslationError && (isLoadingSelectedTranslation || !selectedTranslationData),
    );

    const requestLanguageChange = (nextLanguage: string) => {
        if (nextLanguage === language) return;
        if (translationDirty) {
            setPendingLanguage(nextLanguage);
            return;
        }
        setLanguage(nextLanguage);
    };

    const leaveTranslation = () => {
        if (!pendingLanguage) return;
        setTranslationDirty(false);
        setLanguage(pendingLanguage);
        setPendingLanguage(null);
    };

    useEffect(() => {
        if (selectedLanguage) return;
        if (!language && languages[0]) setLanguage(languages[0].code);
        if (language && !languages.some((item) => item.code === language)) setLanguage(languages[0]?.code ?? null);
    }, [language, languages, selectedLanguage]);
    const waiting = (
        <div className="flex flex-col gap-5" aria-busy="true">
            <span className="sr-only">Loading the translation</span>
            <Skeleton className="h-12 w-4/5" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="mt-6 h-4 w-full" />
            <Skeleton className="h-4 w-3/5" />
        </div>
    );
    if (isLoading) return waiting;
    if (isError)
        return (
            <Alert variant="destructive">
                <AlertDescription>The translations could not be loaded. Reload the page to try again.</AlertDescription>
            </Alert>
        );
    if (!languages.length)
        return (
            <p className="text-sm text-muted-foreground">
                This blog has one language. Add another in Settings to translate its posts.
            </p>
        );
    return (
        <div className="flex flex-col gap-8">
            {!selectedLanguage && (
                <Field className="max-w-60">
                    <FieldLabel htmlFor="translation-language">Language</FieldLabel>
                    <NativeSelect
                        id="translation-language"
                        value={language ?? ''}
                        onChange={(event) => requestLanguageChange(event.target.value)}
                        wrapperClassName="w-full"
                        className="w-full"
                    >
                        {languages.map((item) => (
                            <NativeSelectOption key={item.code} value={item.code}>
                                {item.name}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                </Field>
            )}
            {isLoadingExistingTranslation ? (
                waiting
            ) : isSelectedTranslationError ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        This translation could not be loaded. Reload the page to try again.
                    </AlertDescription>
                </Alert>
            ) : language ? (
                <TranslationEditor
                    key={language + (existing?.id ?? existingSummary?.id ?? 'new')}
                    postId={postId}
                    basePost={sourcePost}
                    language={language}
                    languageLabel={languages.find((item) => item.code === language)?.name}
                    existing={existing}
                    onDirtyChange={setTranslationDirty}
                    onSaveStatusChange={onSaveStatusChange}
                    actionsTarget={actionsTarget}
                    detailsTarget={detailsTarget}
                    publishNote={publishNote}
                />
            ) : null}
            <ConfirmDialog
                open={pendingLanguage !== null}
                onOpenChange={(open) => !open && setPendingLanguage(null)}
                description="Your changes to this translation will be lost."
                tone="unsaved-changes"
                onConfirm={leaveTranslation}
            />
        </div>
    );
}
