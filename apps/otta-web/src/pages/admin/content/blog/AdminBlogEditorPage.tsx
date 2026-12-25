/**
 * Writing an article (and every other post with a title and a text: news, docs, changelog entries).
 *
 * The title, the cover, the summary and the text are the page, in the type and the measure the reader gets. The bar says
 * how the post stands and holds its one next step; everything else about the post is in the details panel, one row per
 * question with its answer on it.
 */
import { toast } from 'sonner';
import { SAID_HERE } from '@/components/editor/reasonOf';
import { cleanCrossposts, CrosspostsField, crosspostsAnswer, crosspostsKey } from '@/components/editor/CrosspostsField';
import { CoverField } from '@/components/editor/CoverField';
import {
    AddressField,
    PublishFields,
    SEARCH_DESCRIPTION_MAX,
    SEARCH_TITLE_MAX,
    SearchFields,
    SwitchField,
    TagsField,
} from '@/components/editor/EditorFields';
import {
    DetailRow,
    DetailSection,
    EditorFrame,
    TitleField,
    useDetailsPanel,
    useSaveShortcut,
    type SaveStatus,
    focusText,
    LeadField,
} from '@/components/editor/EditorFrame';
import { SaveActions } from '@/components/editor/SaveActions';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { AdminBlurbEditor } from './AdminBlurbEditor';
import { AdminPhotoJournalEditor } from './AdminPhotoJournalEditor';
import { AdminBlogTranslationsPanel } from './AdminBlogTranslationsPanel';
import { heroFromPick, heroFromUpload, PRIVATE_IMAGE_MESSAGE, typedImageAddress } from './blogImages';
import { getPublicContentPath, useBlogSurface } from './blogAdminPaths';
import { useCanEditBlogVocabulary, useCanPublishBlogPosts, whoPublishesNote } from './blogVocabulary';
import { fromLocalInput, toLocalInput } from './dateInputs';
import { PostStatusChip } from './postKind';
import { readerType } from './readerType';
import { saveProblem } from './saveProblem';
import { useEveryRow } from './useEveryRow';
import { useWordCount } from './useWordCount';
import { VersionHistory, type BlogPostVersion } from './VersionHistory';
import { VERSION_HISTORY_QUERY_CONFIG } from '@/config/queryConfig';
import { usePageName } from '@/hooks/usePageName';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { api, isApiError } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { useBlogStudio } from '@/ottabase/blog/studio';
import type { MediaLibraryItemLike, MediaSelectionPayload } from '@ottabase/medialibrary';
import {
    type BlogLanguageConfig,
    CONTENT_TYPES,
    type ContentType,
    contentTypeLabel,
    formatShortDate,
    generateSlug,
    type HeroImage,
    type OriginalDate,
    type PhotoJournalItem,
    type PostCrosspost,
    type PostStatus,
    type SeoMeta,
} from '@ottabase/ottablog';
import { parseFuzzyInput, type FuzzyDateTime } from '@ottabase/ottadate';
import { storedFileOf } from '@ottabase/utils/media';
import {
    BlockPalette,
    MediaLibraryTool,
    useOttaEditor,
    type BlockToolConstructable,
    type OutputData,
    type ToolSettings,
} from '@ottabase/ottaeditor';
import { createModelHooks, useApiClient, useApiQuery } from '@ottabase/ottaorm/client';
import '@ottabase/ottarenderer/styles';
import { OttaSelect, type OttaSelectItem } from '@ottabase/ottaselect';
import { JsonEditor, type JsonValue } from '@ottabase/ui/json-editor';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    BrandScope,
    Button,
    cn,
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
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    NativeSelect,
    NativeSelectOption,
    NumberInput,
    PasswordInput,
    Popover,
    PopoverContent,
    PopoverTrigger,
    RollingNumber,
    Skeleton,
} from '@ottabase/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Download, Ellipsis, ExternalLink, FileX2, Languages, Plus, Redo2, Save, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface BlogPost {
    id: string;
    language: string;
    title: string;
    slug: string;
    excerpt: string | null;
    blurbText: string | null;
    crossposts: PostCrosspost[] | null;
    photoNote: string | null;
    photoAlbum: PhotoJournalItem[] | null;
    content: OutputData | null;
    contentType: ContentType;
    status: PostStatus;
    seriesId: string | null;
    seriesOrder: number | null;
    heroImage: HeroImage | null;
    seoMeta: SeoMeta | null;
    meta: Record<string, unknown> | null;
    privateNotes: OutputData | null;
    footnotes: OutputData | null;
    authorId: string | null;
    author?: { id: string; name: string | null; image: string | null } | null;
    isFeatured: boolean;
    allowComments: boolean;
    isProtected?: boolean;
    passwordHint?: string | null;
    originalDate: OriginalDate | null;
    publishAt: number | null;
    publishedAt: number | null;
    maxVersionsToKeep: number | null;
    wordCount: number | null;
    createdAt: number;
    updatedAt: number;
    appId: string | null;
    organizationId: string | null;
    userId: string | null;
}

interface BlogSeries {
    id: string;
    title: string;
    slug: string;
    description: string | null;
    isComplete: boolean;
}

interface BlogTag {
    id: string;
    name: string;
    slug: string;
    color?: string;
}

interface BlogTagLink {
    id: string;
    postId: string;
    tagId: string;
}

interface BlogCategoryLink {
    id: string;
    postId: string;
    categoryId: string;
}

interface BlogCategory {
    id: string;
    name: string;
    slug: string;
    parentId: string | null;
}

const blogPostHooks = createModelHooks<BlogPost>({ entityName: 'posts' });
const blogSeriesHooks = createModelHooks<BlogSeries>({ entityName: 'series' });
const blogPostVersionHooks = createModelHooks<BlogPostVersion>({ entityName: 'post_versions' });
const blogTagHooks = createModelHooks<BlogTag>({ entityName: 'post_tags' });
const blogTagLinkHooks = createModelHooks<BlogTagLink>({ entityName: 'post_tag_links' });
const blogCategoryHooks = createModelHooks<BlogCategory>({ entityName: 'categories' });
const blogCategoryLinkHooks = createModelHooks<BlogCategoryLink>({ entityName: 'post_category_links' });

const ADDRESS_RULE = 'Use letters, numbers, hyphens and underscores.';

/** The same choices in any order. */
function sameIds(a: string[], b: string[]): boolean {
    return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}

/** Triggers a browser download for a text string as a file. */
function downloadText(content: string, filename: string): void {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

// Editor configuration: every block, and a pick from the media library
const getEditorConfig = (placeholder: string) => ({
    defaultPlugins: 'all' as const,
    placeholder,
    minHeight: 200,
    additionalPlugins: [
        {
            name: 'mediaLibrary',
            tool: MediaLibraryTool as unknown as BlockToolConstructable,
            config: {} as ToolSettings,
        },
    ],
});

export function AdminBlogEditorPage() {
    useBlogStudio();
    const params = useParams({ strict: false });
    const search = useSearch({ strict: false }) as { contentType?: string };
    const postId = (params as { postId?: string }).postId;
    // For new posts, use contentType from URL search params (e.g., ?contentType=changelog)
    const defaultContentType = search.contentType as ContentType | undefined;
    const isEditMode = Boolean(postId);

    // Fetch data in the wrapper
    const {
        data: existingPost,
        isLoading: isLoadingPost,
        error: loadError,
        refetch,
    } = blogPostHooks.useDetail(postId || '');
    const { contentPath } = useBlogSurface();
    usePageName(isEditMode ? existingPost?.title : 'New post');

    if (isEditMode && !isLoadingPost && !existingPost) {
        const gone = !loadError || (isApiError(loadError) && loadError.status === 404);
        return (
            <Empty className="mt-16">
                <EmptyIcon>
                    <FileX2 />
                </EmptyIcon>
                <EmptyTitle level={1}>{gone ? 'This post is not here' : 'The post could not be opened'}</EmptyTitle>
                <EmptyDescription>
                    {gone ? 'It may have been deleted, or the link is not complete.' : loadError?.message}
                </EmptyDescription>
                <EmptyContent>
                    {!gone && <Button onClick={() => void refetch()}>Try again</Button>}
                    <Button variant="outline" asChild>
                        <Link to={contentPath}>See every post</Link>
                    </Button>
                </EmptyContent>
            </Empty>
        );
    }

    // Show the page's own shape until the post is here (edit mode)
    if (isEditMode && !existingPost) {
        return (
            <div className="mx-auto flex w-full max-w-[46rem] flex-col gap-6 pt-20" aria-busy="true">
                <span className="sr-only">Loading the post</span>
                <Skeleton className="h-12 w-4/5" />
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="mt-6 aspect-[16/9] w-full rounded-lg" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-3/5" />
            </div>
        );
    }

    // Render the form only when data is ready
    if ((existingPost?.contentType ?? defaultContentType) === 'blurb') {
        return <AdminBlurbEditor initialData={existingPost?.contentType === 'blurb' ? existingPost : undefined} />;
    }
    if ((existingPost?.contentType ?? defaultContentType) === 'photo') {
        return (
            <AdminPhotoJournalEditor initialData={existingPost?.contentType === 'photo' ? existingPost : undefined} />
        );
    }

    return (
        <BlogEditorForm
            postId={postId}
            isEditMode={isEditMode}
            initialData={existingPost ?? undefined}
            defaultContentType={defaultContentType}
        />
    );
}

// Inner component that uses the editor hook - only mounted when data is ready
interface BlogEditorFormProps {
    postId?: string;
    isEditMode: boolean;
    initialData?: BlogPost;
    defaultContentType?: ContentType;
}

function BlogEditorForm({ postId, isEditMode, initialData, defaultContentType }: BlogEditorFormProps) {
    const surface = useBlogSurface();
    const navigate = useNavigate();
    const { user } = useSession();

    // Form state - initialized from props
    const { data: studioState } = useApiQuery<{ languageConfig: BlogLanguageConfig }>({
        entity: 'blog_settings',
        queryKey: ['state'],
        endpoint: '/api/blog/studio/state',
    });
    const supportedLanguages = studioState?.languageConfig.supportedLanguages ?? [{ code: 'en', name: 'English' }];
    const [language, setLanguage] = useState(
        initialData?.language || studioState?.languageConfig.defaultLanguage || 'en',
    );
    const [title, setTitle] = useState(initialData?.title || '');
    const [slug, setSlug] = useState(initialData?.slug || '');
    const [excerpt, setExcerpt] = useState(initialData?.excerpt || '');
    const [contentType, setContentType] = useState<ContentType>(
        initialData?.contentType || defaultContentType || 'blog',
    );
    const [status, setStatus] = useState<PostStatus>(initialData?.status || 'draft');
    const [isFeatured, setIsFeatured] = useState(initialData?.isFeatured || false);
    const [allowComments, setAllowComments] = useState(initialData?.allowComments ?? true);
    const [isProtected, setIsProtected] = useState(initialData?.isProtected ?? false);
    const [passwordHint, setPasswordHint] = useState(initialData?.passwordHint ?? '');
    const [password, setPassword] = useState(''); // transient: only sent when setting/changing
    const [publishAt, setPublishAt] = useState(toLocalInput(initialData?.publishAt));

    useEffect(() => {
        if (!initialData && studioState?.languageConfig.defaultLanguage)
            setLanguage(studioState.languageConfig.defaultLanguage);
    }, [initialData, studioState?.languageConfig.defaultLanguage]);

    // When the content was originally written — a fuzzy date ("Late May 2010", "Summer 1998")
    const [originalDate, setOriginalDate] = useState<FuzzyDateTime | null>(
        (initialData?.originalDate as FuzzyDateTime | null) ?? null,
    );
    const [originalDateInput, setOriginalDateInput] = useState(initialData?.originalDate?.label ?? '');

    // The same post on Instagram/X/Facebook, one optionally flagged as where it started.
    const [crossposts, setCrossposts] = useState<PostCrosspost[]>(initialData?.crossposts ?? []);

    // Hero image state
    const [heroImage, setHeroImage] = useState<HeroImage | null>(initialData?.heroImage || null);
    const [isUploadingHero, setIsUploadingHero] = useState(false);
    // SEO state - initialized from props
    const [seoTitle, setSeoTitle] = useState(initialData?.seoMeta?.title || '');
    const [seoDescription, setSeoDescription] = useState(initialData?.seoMeta?.description || '');
    const [seoKeywords, setSeoKeywords] = useState(initialData?.seoMeta?.keywords?.join(', ') || '');
    const [seoNoIndex, setSeoNoIndex] = useState(initialData?.seoMeta?.noIndex || false);

    // Custom meta: free-form k/v JSON, not used by the engine. Tree-edited via the @ottabase/ui/json-editor JsonEditor.
    const [meta, setMeta] = useState<Record<string, unknown>>(
        (initialData?.meta as Record<string, unknown> | null) ?? {},
    );

    // Series state
    const [seriesId, setSeriesId] = useState<string | null>(initialData?.seriesId || null);
    const [seriesOrder, setSeriesOrder] = useState<number | null>(initialData?.seriesOrder || null);

    // Version history settings
    const [maxVersionsToKeep, setMaxVersionsToKeep] = useState<number | null>(initialData?.maxVersionsToKeep || null);

    // Tag state
    const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);

    // Category state (many-to-many via PostCategoryLink)
    const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);

    // Fetch all available tags
    const { rows: allTags } = useEveryRow<BlogTag>(blogTagHooks as never);

    // OttaSelect tag value: derive from selectedTagIds + allTags
    const selectedTagItems = useMemo<OttaSelectItem[]>(() => {
        return selectedTagIds
            .map((id) => allTags.find((t) => t.id === id))
            .filter(Boolean)
            .map((t) => ({ id: t!.id, name: t!.name }));
    }, [selectedTagIds, allTags]);

    // Fetch categories
    const { rows: allCategories } = useEveryRow<BlogCategory>(blogCategoryHooks as never);

    // Build category tree label (e.g. "Parent > Child")
    const categoryLabel = useCallback(
        (cat: BlogCategory): string => {
            if (!cat.parentId) return cat.name;
            const parent = allCategories.find((c) => c.id === cat.parentId);
            return parent ? `${categoryLabel(parent)} > ${cat.name}` : cat.name;
        },
        [allCategories],
    );

    // Category items for OttaSelect
    const categoryItems = useMemo<OttaSelectItem[]>(() => {
        return allCategories.map((c) => ({ id: c.id, name: categoryLabel(c) }));
    }, [allCategories, categoryLabel]);

    // OttaSelect category value: derive from selectedCategoryIds + allCategories
    const selectedCategoryItems = useMemo<OttaSelectItem[]>(() => {
        return selectedCategoryIds
            .map((id) => allCategories.find((c) => c.id === id))
            .filter(Boolean)
            .map((c) => ({ id: c!.id, name: categoryLabel(c!) }));
    }, [selectedCategoryIds, allCategories, categoryLabel]);

    // Fetch tag links for this post (edit mode)
    const {
        rows: tagLinks,
        loaded: tagLinksLoaded,
        refetch: refetchTagLinks,
    } = useEveryRow<BlogTagLink>(blogTagLinkHooks, { where: { postId } }, { enabled: isEditMode && !!postId });

    // Sync selectedTagIds from server on load (clears local state when server returns empty)
    useEffect(() => {
        if (tagLinksLoaded) {
            setSelectedTagIds(tagLinks.map((tl) => tl.tagId));
        }
    }, [tagLinks, tagLinksLoaded]);

    const canEditVocabulary = useCanEditBlogVocabulary();
    const canPublish = useCanPublishBlogPosts();
    const createTag = blogTagHooks.useCreate();
    const createTagLink = blogTagLinkHooks.useCreate();
    const deleteTagLink = blogTagLinkHooks.useDelete();

    // Fetch category links for this post (edit mode)
    const {
        rows: categoryLinks,
        loaded: categoryLinksLoaded,
        refetch: refetchCategoryLinks,
    } = useEveryRow<BlogCategoryLink>(
        blogCategoryLinkHooks,
        { where: { postId } },
        { enabled: isEditMode && !!postId },
    );

    // Sync selectedCategoryIds from server on load (clears local state when server returns empty)
    useEffect(() => {
        if (categoryLinksLoaded) {
            setSelectedCategoryIds(categoryLinks.map((cl) => cl.categoryId));
        }
    }, [categoryLinks, categoryLinksLoaded]);

    const createCategoryLink = blogCategoryLinkHooks.useCreate();
    const deleteCategoryLink = blogCategoryLinkHooks.useDelete();

    // Fetch series list for dropdown
    const { rows: seriesList } = useEveryRow<BlogSeries>(blogSeriesHooks as never);

    // Build series items for OttaSelect
    const seriesItems = useMemo<OttaSelectItem[]>(() => {
        return seriesList.map((s) => ({ id: s.id, name: s.isComplete ? `${s.title} (complete)` : s.title }));
    }, [seriesList]);

    const selectedSeriesItem = useMemo<OttaSelectItem | null>(() => {
        if (!seriesId) return null;
        return seriesItems.find((s) => s.id === seriesId) ?? null;
    }, [seriesId, seriesItems]);

    const {
        data: versionsData,
        refetch: refetchVersions,
        isLoading: isLoadingVersions,
    } = blogPostVersionHooks.useList(
        {
            where: postId ? { postId } : undefined,
            orderBy: 'versionNumber',
            orderDirection: 'desc',
            // The API answers with 15 unless asked: older versions could not be reached, nor pruned
            limit: 100,
        },
        {
            enabled: isEditMode && !!postId,
            ...VERSION_HISTORY_QUERY_CONFIG,
        },
    );
    // Normalize: API may return array or { data: array, pagination }
    const versions = useMemo(() => {
        if (!isEditMode) return [];
        if (Array.isArray(versionsData)) return versionsData;
        const data = versionsData as { data?: BlogPostVersion[] } | undefined;
        return Array.isArray(data?.data) ? data.data : [];
    }, [isEditMode, versionsData]);

    // API hooks
    const createPost = blogPostHooks.useCreate();
    const updatePost = blogPostHooks.useUpdate();
    const deletePost = blogPostHooks.useDelete();
    const createVersion = blogPostVersionHooks.useCreate(SAID_HERE);
    const deleteVersion = blogPostVersionHooks.useDelete();

    const queryClient = useQueryClient();
    const apiClient = useApiClient();
    const slugCheckSequence = useRef(0);

    // One flag for the whole save: the version, the post, its links and the read that follows. A mutation's own
    // isPending goes quiet between those steps, and the button would come back halfway.
    const [isSaving, setIsSaving] = useState(false);
    // Reading an editor clears its "unsaved" flag, so a save that then fails has to say so itself.
    const [saveFailed, setSaveFailed] = useState(false);
    // The text was replaced from outside the canvas (a version brought back, a block from the palette).
    const [textReplaced, setTextReplaced] = useState(false);

    const [detailsOpen, setDetailsOpen] = useDetailsPanel();
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [writingLanguage, setWritingLanguage] = useState<string | null>(null);
    const [translationDirty, setTranslationDirty] = useState(false);
    const [translationSave, setTranslationSave] = useState<SaveStatus>('saved');
    const [translationActionsTarget, setTranslationActionsTarget] = useState<HTMLDivElement | null>(null);
    const [translationDetailsTarget, setTranslationDetailsTarget] = useState<HTMLDivElement | null>(null);
    const [pendingWritingLanguage, setPendingWritingLanguage] = useState<string | null>(null);
    const baseLanguage = initialData?.language ?? language;
    const isWritingTranslation = writingLanguage !== null && writingLanguage !== baseLanguage;
    const changeWritingLanguage = (next: string) => {
        if (next === (writingLanguage ?? baseLanguage)) return;
        if (translationDirty) {
            setPendingWritingLanguage(next);
            return;
        }
        setWritingLanguage(next === baseLanguage ? null : next);
    };
    const [slugStatus, setSlugStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
    const [deletePostDialog, setDeletePostDialog] = useState(false);
    const [alertDialog, setAlertDialog] = useState<{ open: boolean; title: string; message: string }>({
        open: false,
        title: '',
        message: '',
    });
    const [pendingSavedPostId, setPendingSavedPostId] = useState<string | null>(null);
    const [slugError, setSlugError] = useState<string | null>(null);
    const [titleError, setTitleError] = useState<string | null>(null);
    const titleRef = useRef<HTMLTextAreaElement>(null);
    // What the fields hold now, and what the last save sent. Writing goes on while a save is under way, so when the
    // stored post comes back a field takes its value only if nobody has touched that field since.
    const fields = {
        language,
        title,
        slug,
        excerpt,
        contentType,
        status,
        isFeatured,
        allowComments,
        isProtected,
        password,
        passwordHint,
        publishAt,
        originalDate,
        originalDateInput,
        crossposts,
        heroImage,
        seoTitle,
        seoDescription,
        seoKeywords,
        seoNoIndex,
        meta,
        seriesId,
        seriesOrder,
        maxVersionsToKeep,
    };
    const fieldsRef = useRef(fields);
    fieldsRef.current = fields;
    const sentRef = useRef<typeof fields | null>(null);

    useEffect(() => {
        const sent = sentRef.current;
        if (!sent || !initialData) return;
        sentRef.current = null;
        const stored: { [K in keyof typeof fields]: [(value: (typeof fields)[K]) => void, (typeof fields)[K]] } = {
            language: [setLanguage, initialData.language ?? studioState?.languageConfig.defaultLanguage ?? 'en'],
            title: [setTitle, initialData.title ?? ''],
            slug: [setSlug, initialData.slug ?? ''],
            excerpt: [setExcerpt, initialData.excerpt ?? ''],
            contentType: [setContentType, initialData.contentType ?? 'blog'],
            status: [setStatus, initialData.status ?? 'draft'],
            isFeatured: [setIsFeatured, initialData.isFeatured ?? false],
            allowComments: [setAllowComments, initialData.allowComments ?? true],
            isProtected: [setIsProtected, initialData.isProtected ?? false],
            // The password is never read back: the field empties, and "Unchanged" stands in for it
            password: [setPassword, ''],
            passwordHint: [setPasswordHint, initialData.passwordHint ?? ''],
            publishAt: [setPublishAt, toLocalInput(initialData.publishAt)],
            originalDate: [setOriginalDate, (initialData.originalDate as FuzzyDateTime | null) ?? null],
            originalDateInput: [setOriginalDateInput, initialData.originalDate?.label ?? ''],
            crossposts: [setCrossposts, initialData.crossposts ?? []],
            heroImage: [setHeroImage, initialData.heroImage ?? null],
            seoTitle: [setSeoTitle, initialData.seoMeta?.title ?? ''],
            seoDescription: [setSeoDescription, initialData.seoMeta?.description ?? ''],
            seoKeywords: [setSeoKeywords, initialData.seoMeta?.keywords?.join(', ') ?? ''],
            seoNoIndex: [setSeoNoIndex, initialData.seoMeta?.noIndex ?? false],
            meta: [setMeta, (initialData.meta as Record<string, unknown> | null) ?? {}],
            seriesId: [setSeriesId, initialData.seriesId ?? null],
            seriesOrder: [setSeriesOrder, initialData.seriesOrder ?? null],
            maxVersionsToKeep: [setMaxVersionsToKeep, initialData.maxVersionsToKeep ?? null],
        };
        for (const key of Object.keys(stored) as (keyof typeof fields)[]) {
            if (JSON.stringify(fieldsRef.current[key]) !== JSON.stringify(sent[key])) continue;
            const [set, value] = stored[key] as [(value: unknown) => void, unknown];
            set(value);
        }
    }, [initialData, studioState?.languageConfig.defaultLanguage]);

    // Content editors - initialData is guaranteed to be available in edit mode
    const mainEditor = useOttaEditor({
        ...getEditorConfig('Start writing, or press / for a block'),
        data: initialData?.content ?? undefined,
    });

    const notesEditor = useOttaEditor({
        ...getEditorConfig('Loose ends, sources, things to cut'),
        data: initialData?.privateNotes ?? undefined,
    });

    const footnotesEditor = useOttaEditor({
        ...getEditorConfig('Add a source or an aside'),
        data: initialData?.footnotes ?? undefined,
    });

    // Dirty state: form fields or any editor (EditorJS) has changes (Save enabled when dirty in edit mode)
    const isDirty = useMemo(() => {
        if (!initialData && !isEditMode) return true; // New post: allow save
        const formSame =
            initialData &&
            language === (initialData.language ?? studioState?.languageConfig.defaultLanguage ?? 'en') &&
            title === (initialData.title ?? '') &&
            slug === (initialData.slug ?? '') &&
            excerpt === (initialData.excerpt ?? '') &&
            contentType === initialData.contentType &&
            status === initialData.status &&
            isFeatured === initialData.isFeatured &&
            allowComments === initialData.allowComments &&
            isProtected === (initialData.isProtected ?? false) &&
            (passwordHint ?? '') === (initialData.passwordHint ?? '') &&
            !password &&
            (publishAt || '') === toLocalInput(initialData.publishAt) &&
            JSON.stringify(originalDate) === JSON.stringify(initialData.originalDate ?? null) &&
            (seriesId ?? '') === (initialData.seriesId ?? '') &&
            (seriesOrder ?? '') === (initialData.seriesOrder ?? '') &&
            (maxVersionsToKeep ?? '') === (initialData.maxVersionsToKeep ?? '') &&
            JSON.stringify(heroImage) === JSON.stringify(initialData.heroImage) &&
            crosspostsKey(crossposts) === crosspostsKey(initialData.crossposts) &&
            JSON.stringify({
                title: seoTitle,
                description: seoDescription,
                keywords: seoKeywords
                    ?.split(',')
                    .map((k) => k.trim())
                    .filter(Boolean),
                noIndex: seoNoIndex,
            }) ===
                JSON.stringify({
                    title: initialData.seoMeta?.title ?? '',
                    description: initialData.seoMeta?.description ?? '',
                    keywords: initialData.seoMeta?.keywords ?? [],
                    noIndex: initialData.seoMeta?.noIndex ?? false,
                }) &&
            JSON.stringify(meta ?? {}) === JSON.stringify(initialData.meta ?? {});
        const formDirty = !initialData ? false : !formSame;
        const editorDirty =
            mainEditor.hasUnsavedChanges || notesEditor.hasUnsavedChanges || footnotesEditor.hasUnsavedChanges;
        return formDirty || editorDirty;
    }, [
        language,
        title,
        slug,
        excerpt,
        contentType,
        status,
        isFeatured,
        allowComments,
        isProtected,
        password,
        passwordHint,
        publishAt,
        originalDate,
        seriesId,
        seriesOrder,
        maxVersionsToKeep,
        crossposts,
        heroImage,
        seoTitle,
        seoDescription,
        seoKeywords,
        seoNoIndex,
        meta,
        initialData,
        isEditMode,
        studioState?.languageConfig.defaultLanguage,
        mainEditor.hasUnsavedChanges,
        notesEditor.hasUnsavedChanges,
        footnotesEditor.hasUnsavedChanges,
    ]);

    const vocabularyDirty =
        isEditMode &&
        tagLinksLoaded &&
        categoryLinksLoaded &&
        (!sameIds(
            selectedTagIds,
            tagLinks.map((link) => link.tagId),
        ) ||
            !sameIds(
                selectedCategoryIds,
                categoryLinks.map((link) => link.categoryId),
            ));
    const needsSave = isDirty || vocabularyDirty || saveFailed || textReplaced;
    const saveDisabled = isSaving || (isEditMode && !needsSave);

    // Navigation guard: warn on leave only when there's actual user input to lose.
    // New post mode: warn if title typed or any editor has content.
    // Edit mode: warn if the form, its tags or an editor differ from the saved data.
    const hasWork =
        title.trim() !== '' ||
        excerpt.trim() !== '' ||
        saveFailed ||
        textReplaced ||
        mainEditor.hasUnsavedChanges ||
        notesEditor.hasUnsavedChanges ||
        footnotesEditor.hasUnsavedChanges;
    const shouldWarnOnLeave = isEditMode ? needsSave : hasWork;

    const { blocker, allowNavigateRef } = useEditorLeaveGuard(shouldWarnOnLeave || translationDirty);

    const applyVersionToEditor = async (version: BlogPostVersion) => {
        if (!version) return;

        handleTitleChange(version.title || '');
        setExcerpt(version.excerpt || '');

        if (version.content) {
            await mainEditor.render(version.content);
        } else {
            await mainEditor.clear();
        }

        if (version.privateNotes) {
            await notesEditor.render(version.privateNotes);
        } else {
            await notesEditor.clear();
        }

        if (version.footnotes) {
            await footnotesEditor.render(version.footnotes);
        } else {
            await footnotesEditor.clear();
        }

        setTextReplaced(true);
    };

    // Slug availability check: run only on Title or Slug blur (not on every keystroke)
    const doSlugCheck = useCallback(
        (slugToCheck?: string) => {
            const sequence = ++slugCheckSequence.current;
            const toCheck = (slugToCheck ?? (slug || generateSlug(title))).trim();
            if (!toCheck) {
                setSlugStatus('idle');
                setSlugError(null);
                return;
            }
            const isSlugValid = /^[A-Za-z0-9_-]+$/.test(toCheck);
            if (!isSlugValid) {
                setSlugStatus('idle');
                setSlugError(ADDRESS_RULE);
                return;
            }
            setSlugError(null);
            setSlugStatus('checking');
            const params = new URLSearchParams();
            params.set('uniqueField', 'slug');
            params.set('uniqueValue', toCheck);
            if (postId) params.set('uniqueIgnoreId', postId);

            // Server: GET /api/ottaorm/posts/unique applies RLS (org + app from security context).
            // For posts, userId is omitted on the server so slug is unique per organization + app (matches DB).
            // Optional where appId for edit mode aligns with the saved row when client context matches.
            if (initialData?.appId) {
                params.set('where', JSON.stringify({ appId: initialData.appId }));
            }

            queryClient
                .fetchQuery({
                    queryKey: ['posts', 'slug-availability', params.toString()],
                    queryFn: ({ signal }) =>
                        apiClient<{ unique: boolean }>(`/api/ottaorm/posts/unique?${params.toString()}`, { signal }),
                    staleTime: 0,
                    meta: { errorPresentation: 'local' },
                })
                .then((result) => {
                    if (sequence === slugCheckSequence.current) setSlugStatus(result.unique ? 'available' : 'taken');
                })
                .catch(() => {
                    if (sequence === slugCheckSequence.current) {
                        setSlugStatus('idle');
                        setSlugError('The address could not be checked. It is checked again when you save.');
                    }
                });
        },
        [slug, title, postId, initialData?.appId, queryClient, apiClient],
    );

    // Initial slug (from server) – only run availability check when slug has changed from this
    const initialSlug = (initialData?.slug ?? '').trim();

    // Auto-generate slug from title only on Title blur (not on every keystroke)
    const handleTitleChange = (newTitle: string) => {
        slugCheckSequence.current++;
        setTitle(newTitle);
        setSlugStatus('idle');
    };

    const handleTitleBlur = () => {
        if (!isEditMode || !slug) {
            const newSlug = generateSlug(title);
            setSlug(newSlug);
            if (newSlug !== initialSlug) doSlugCheck(newSlug);
        } else if (slug.trim() !== initialSlug) {
            doSlugCheck();
        }
    };

    const handleSlugBlur = () => {
        if (slug.trim() !== initialSlug) doSlugCheck();
    };

    const uploadHeroFile = async (file: File) => {
        setIsUploadingHero(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('purpose', 'media');

            const data = await api<{ file?: MediaLibraryItemLike }>('/api/files', {
                method: 'POST',
                body: formData,
            });
            if (!data.file) return;
            // The stored file, never its URL. A private upload cannot be shown in a post.
            const next = heroFromUpload(storedFileOf(data.file), file.name, heroImage);
            if (next) setHeroImage(next);
            else setAlertDialog({ open: true, title: 'Private file', message: PRIVATE_IMAGE_MESSAGE });
        } catch (error) {
            console.error('Hero image upload failed:', error);
            setAlertDialog({ open: true, title: 'Error', message: 'Failed to upload image. Please try again.' });
        } finally {
            setIsUploadingHero(false);
        }
    };

    const handleHeroFile = async (file: File) => {
        if (!file.type.startsWith('image/')) {
            setAlertDialog({
                open: true,
                title: 'That is not a picture',
                message: 'Drop an image file for the cover.',
            });
            return;
        }
        await uploadHeroFile(file);
    };

    /** Says whether the pick could be used. */
    const handleHeroMediaSelect = (item: MediaSelectionPayload): boolean => {
        const next = heroFromPick(item, heroImage);
        if (!next) {
            setAlertDialog({ open: true, title: 'Private file', message: PRIVATE_IMAGE_MESSAGE });
            return false;
        }
        setHeroImage(next);
        return true;
    };

    // A typed address is an outside image, kept as typed. Only https: a post page is served over it.
    const handleHeroAddress = (value: string): boolean => {
        const address = typedImageAddress(value);
        if (!address) return false;
        setHeroImage({ ...heroImage, image: address });
        return true;
    };

    // Get next version number
    const getNextVersionNumber = (): number => {
        if (versions.length === 0) return 1;
        const maxVersion = Math.max(...versions.map((v) => v.versionNumber));
        return maxVersion + 1;
    };

    // Prune old versions if maxVersionsToKeep is set
    const pruneOldVersions = async (versionList: BlogPostVersion[], keepCount: number) => {
        if (keepCount < 1 || versionList.length <= keepCount) return;

        const versionsToDelete = versionList.slice(keepCount);
        for (const version of versionsToDelete) {
            try {
                await deleteVersion.mutateAsync(version.id);
            } catch (error) {
                console.error('Failed to delete old version:', error);
            }
        }
    };

    // Where the post lives, up to its own words: /blog/, /changelog/ or /docs/
    const addressPrefix = getPublicContentPath('', contentType);

    // Save post
    const handleSave = async (publishNow = false) => {
        if (isSaving) return;
        if (!title.trim()) {
            setTitleError('Give it a title first. The address comes from it.');
            titleRef.current?.focus();
            return;
        }

        const baseSlug = (slug || generateSlug(title)).trim();
        if (!/^[A-Za-z0-9_-]+$/.test(baseSlug)) {
            setAlertDialog({ open: true, title: 'The address needs a change', message: ADDRESS_RULE });
            return;
        }

        if (slugStatus === 'taken') {
            setAlertDialog({
                open: true,
                title: 'That address is taken',
                message: `Another post already lives at ${addressPrefix}${baseSlug}. Change a word in the address under the title.`,
            });
            return;
        }

        if (isProtected && !initialData?.isProtected && !password.trim()) {
            setDetailsOpen(true);
            setAlertDialog({
                open: true,
                title: 'Set the password first',
                message: 'This post is set to ask readers for a password. Write one under Readers in the details.',
            });
            return;
        }

        const publishAtValue = fromLocalInput(publishAt);
        // A draft with a publish date becomes scheduled, which puts it live later. Someone who may
        // not publish keeps a draft: the server would refuse the schedule and save nothing.
        const shouldAutoSchedule =
            canPublish && Boolean(publishAtValue) && (status === 'draft' || status === 'scheduled');
        const resolvedStatus: PostStatus = publishNow ? 'published' : shouldAutoSchedule ? 'scheduled' : status;

        // Before an editor is read: reading one clears its "unsaved" flag
        if (resolvedStatus === 'scheduled' && !publishAtValue) {
            setDetailsOpen(true);
            setAlertDialog({
                open: true,
                title: 'Pick a time',
                message: 'A scheduled post needs a date and a time. Set it under Publishing in the details.',
            });
            return;
        }

        setIsSaving(true);
        try {
            // Get editor content
            const content = await mainEditor.save();
            const privateNotes = await notesEditor.save();
            const footnotes = await footnotesEditor.save();
            // A ready editor that returns nothing failed to read its own text. Saving the rest would look like a
            // success and quietly keep the old text, so stop and say so.
            if (mainEditor.isReady && !content) {
                setSaveFailed(true);
                setAlertDialog({
                    open: true,
                    title: 'The text could not be read',
                    message: 'Nothing was saved. Copy your recent changes, reload the page and try again.',
                });
                return;
            }

            // Build SEO meta
            const seoMeta: SeoMeta = {
                title: seoTitle || undefined,
                description: seoDescription || undefined,
                keywords: seoKeywords
                    ? seoKeywords
                          .split(',')
                          .map((k) => k.trim())
                          .filter(Boolean)
                    : undefined,
                noIndex: seoNoIndex,
                ogType: 'article',
                twitterCard: 'summary_large_image',
                // No field edits it here (an import or the API sets it), so a save must not drop it.
                ogImage: initialData?.seoMeta?.ogImage,
            };

            if (baseSlug !== slug) {
                setSlug(baseSlug);
            }

            const publishAtPayload = publishNow || resolvedStatus !== 'scheduled' ? null : publishAtValue;
            const expectedUpdatedAt = initialData?.updatedAt ? new Date(initialData.updatedAt).getTime() : undefined;

            const postData: Partial<BlogPost> & { expectedUpdatedAt?: number } = {
                language,
                title,
                slug: baseSlug,
                excerpt: excerpt || null,
                content: content || undefined,
                contentType,
                status: resolvedStatus,
                // Empty clears the column; the server rejects anything that is not a real URL.
                crossposts: cleanCrossposts(crossposts),
                heroImage,
                seoMeta,
                meta: meta && Object.keys(meta).length > 0 ? meta : null,
                privateNotes: privateNotes || undefined,
                footnotes: footnotes || undefined,
                isFeatured,
                allowComments,
                isProtected,
                passwordHint: passwordHint || undefined,
                ...(isProtected && password.trim() ? { password: password.trim() } : {}),
                // Only send originalDate when the input is clean: a successful parse or an
                // explicit clear. An unparseable mid-edit string omits the field so PATCH
                // semantics preserve the existing value instead of erasing it.
                ...(originalDate || !originalDateInput.trim() ? { originalDate } : {}),
                publishAt: publishAtPayload,
                ...(expectedUpdatedAt !== undefined ? { expectedUpdatedAt } : {}),
                seriesId,
                seriesOrder,
                maxVersionsToKeep,
            };

            // Create version snapshot before saving (edit mode only)
            let versionKept = true;
            if (isEditMode && postId && initialData) {
                try {
                    await createVersion.mutateAsync({
                        postId,
                        versionNumber: getNextVersionNumber(),
                        title: initialData.title,
                        content: initialData.content,
                        excerpt: initialData.excerpt,
                        privateNotes: initialData.privateNotes,
                        footnotes: initialData.footnotes,
                        wordCount: initialData.wordCount,
                        changedBy: user?.id ?? undefined,
                    });
                } catch (error) {
                    console.error('Failed to create version:', error);
                    // Continue with save even if version creation fails; said once the save is through
                    versionKept = false;
                }
            }

            if (isEditMode && postId) {
                await updatePost.mutateAsync({ id: postId, data: postData });
                if (!versionKept) {
                    toast.warning('Saved, without a version to go back to', {
                        description: 'The text from before this save was not kept.',
                    });
                }
                setStatus(resolvedStatus);
                sentRef.current = { ...fields, slug: baseSlug, status: resolvedStatus };
                // Invalidate post detail; when initialData refreshes we sync form state so isDirty stays false
                await queryClient.invalidateQueries({ queryKey: ['posts'] });

                /*
                 * The post is saved by this point. Its tag and category links are separate writes,
                 * and `Promise.all` used to throw the first failure straight to the catch below —
                 * which skipped the refetches, skipped categories entirely, skipped version pruning,
                 * and told the author the post had not been saved when it had.
                 *
                 * allSettled instead: attempt every link, always refetch so the form shows what the
                 * server actually holds rather than the optimistic selection, and report the misses
                 * as what they are. Saving again retries only the links that are still missing.
                 */
                const settleLinks = async (mutations: Promise<unknown>[], refetch: () => Promise<unknown>) => {
                    if (mutations.length === 0) return 0;
                    const results = await Promise.allSettled(mutations);
                    await refetch();
                    return results.filter((result) => result.status === 'rejected').length;
                };

                // Sync tag links: remove deleted, add new
                const existingTagIds = tagLinks.map((tl) => tl.tagId);
                const toAdd = selectedTagIds.filter((id) => !existingTagIds.includes(id));
                const toRemove = tagLinks.filter((tl) => !selectedTagIds.includes(tl.tagId));
                const tagFailures = await settleLinks(
                    [
                        ...toAdd.map((tagId) => createTagLink.mutateAsync({ postId, tagId })),
                        ...toRemove.map((tl) => deleteTagLink.mutateAsync(tl.id)),
                    ],
                    refetchTagLinks,
                );

                // Sync category links: remove deleted, add new
                const existingCatIds = categoryLinks.map((cl) => cl.categoryId);
                const catsToAdd = selectedCategoryIds.filter((id) => !existingCatIds.includes(id));
                const catsToRemove = categoryLinks.filter((cl) => !selectedCategoryIds.includes(cl.categoryId));
                const categoryFailures = await settleLinks(
                    [
                        ...catsToAdd.map((categoryId) => createCategoryLink.mutateAsync({ postId, categoryId })),
                        ...catsToRemove.map((cl) => deleteCategoryLink.mutateAsync(cl.id)),
                    ],
                    refetchCategoryLinks,
                );

                if (tagFailures + categoryFailures > 0) {
                    setAlertDialog({
                        open: true,
                        title: 'Saved, but some links did not stick',
                        message: `The post was saved. ${tagFailures + categoryFailures} tag or category change${tagFailures + categoryFailures === 1 ? '' : 's'} could not be applied. The details now show what is stored. Adjust them and save again.`,
                    });
                }

                // Prune old versions if setting is enabled
                if (maxVersionsToKeep && maxVersionsToKeep > 0) {
                    const refreshed = await refetchVersions();
                    const latestVersions = ((refreshed.data || []) as BlogPostVersion[]) ?? [];
                    await pruneOldVersions(latestVersions, maxVersionsToKeep);
                }
                setSaveFailed(false);
                setTextReplaced(false);
                // Stay on same editor page after save
            } else {
                const created = await createPost.mutateAsync(postData);
                setSaveFailed(false);

                // Links for the new post, best-effort for the reason above — and it matters most
                // here: the post EXISTS now, so letting a failed tag link reach the catch below
                // reports "could not save" for a post that saved, and the retry creates a second one.
                const newPostId = (created as { id?: string })?.id;
                const linkFailures = newPostId
                    ? (
                          await Promise.allSettled([
                              ...selectedTagIds.map((tagId) => createTagLink.mutateAsync({ postId: newPostId, tagId })),
                              ...selectedCategoryIds.map((categoryId) =>
                                  createCategoryLink.mutateAsync({ postId: newPostId, categoryId }),
                              ),
                          ])
                      ).filter((result) => result.status === 'rejected').length
                    : 0;

                if (linkFailures > 0) {
                    setPendingSavedPostId(newPostId ?? null);
                    setAlertDialog({
                        open: true,
                        title: 'Saved, but some links did not stick',
                        message: `The post was created. ${linkFailures} tag or category change${linkFailures === 1 ? '' : 's'} could not be applied. Check them in the details and save again.`,
                    });
                }

                if (linkFailures === 0) {
                    // Go to the new post's editor so user stays on "blog details" for that post.
                    // Mark as intentional so the navigation guard doesn't block the redirect.
                    allowNavigateRef.current = true;
                    if (newPostId) {
                        navigate({ to: surface.editPath(newPostId) });
                    } else {
                        navigate({ to: surface.contentPath });
                    }
                }
            }
        } catch (error) {
            console.error('Failed to save post:', error);
            setSaveFailed(true);
            const problem = saveProblem(error);
            if (problem) setAlertDialog({ open: true, ...problem });
        } finally {
            setIsSaving(false);
        }
    };

    const dismissAlertDialog = () => {
        setAlertDialog((current) => ({ ...current, open: false }));
        if (!pendingSavedPostId) return;
        const savedPostId = pendingSavedPostId;
        setPendingSavedPostId(null);
        allowNavigateRef.current = true;
        navigate({ to: surface.editPath(savedPostId) });
    };

    const handleDeleteVersion = async (version: BlogPostVersion) => {
        try {
            await deleteVersion.mutateAsync(version.id);
            await refetchVersions();
        } catch (error) {
            console.error('Failed to delete version:', error);
            setAlertDialog({
                open: true,
                title: 'The version was not deleted',
                message: isApiError(error) ? error.message : 'Try again in a moment.',
            });
        }
    };

    const handleDeletePost = async () => {
        if (deletePostDialog && postId) {
            try {
                await deletePost.mutateAsync(postId);
                // The post is gone: no unsaved changes to warn about.
                allowNavigateRef.current = true;
                navigate({ to: surface.contentPath });
            } catch (error) {
                console.error('Failed to delete post:', error);
                setAlertDialog({
                    open: true,
                    title: 'The post was not deleted',
                    message: isApiError(error) ? error.message : 'Try again in a moment.',
                });
            } finally {
                setDeletePostDialog(false);
            }
        }
    };

    const words = useWordCount(mainEditor.editorRef, mainEditor.isReady);
    const reader = readerType();
    const kind = contentTypeLabel(contentType).toLowerCase();
    const languageName = (code: string) => supportedLanguages.find((item) => item.code === code)?.name ?? code;
    const canTranslate = isEditMode && supportedLanguages.some((item) => item.code !== baseLanguage);
    const saveStatus: SaveStatus = isSaving
        ? 'saving'
        : saveFailed
          ? 'failed'
          : isEditMode
            ? needsSave
                ? 'dirty'
                : 'saved'
            : hasWork
              ? 'dirty'
              : 'new';

    // A draft with a time on it publishes itself, so its button says so
    const schedules =
        canPublish && Boolean(fromLocalInput(publishAt)) && (status === 'draft' || status === 'scheduled');
    useSaveShortcut(() => void handleSave(false), !saveDisabled && !isWritingTranslation);

    // A category and a tag can share a name; it is said once
    const tagNames = [...new Set([...selectedCategoryItems, ...selectedTagItems].map((item) => item.name))].join(', ');
    const metaCount = Object.keys(meta ?? {}).length;
    const searchTooLong =
        (seoTitle || title).length > SEARCH_TITLE_MAX || seoDescription.length > SEARCH_DESCRIPTION_MAX;

    const details = (
        <>
            <div ref={setTranslationDetailsTarget} className={isWritingTranslation ? 'border-b' : 'hidden'} />
            {isWritingTranslation && (
                <div className="flex flex-col gap-3 border-b py-5">
                    <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                        These belong to the post in every language. Saving them also saves your changes to the original,
                        not this translation.
                    </p>
                    <Button
                        variant="outline"
                        onClick={() => handleSave(false)}
                        disabled={saveDisabled}
                        loading={isSaving}
                    >
                        <Save className="draw-line" />
                        Save the original
                    </Button>
                </div>
            )}
            <div className={isWritingTranslation ? 'hidden' : undefined}>
                <DetailSection title="Publishing">
                    <PublishFields
                        status={status}
                        onStatusChange={setStatus}
                        statusLabel="Post status"
                        canPublish={canPublish}
                        storedStatus={initialData?.status}
                        publishAt={publishAt}
                        onPublishAtChange={setPublishAt}
                        dateSchedules
                        note={canPublish ? undefined : whoPublishesNote()}
                    >
                        {initialData?.publishedAt && (
                            <p className="text-[0.8125rem] text-muted-foreground">
                                First published {formatShortDate(initialData.publishedAt)}
                            </p>
                        )}
                    </PublishFields>
                </DetailSection>
            </div>

            <DetailRow title="Topics" answer={tagNames || 'None yet'}>
                <Field>
                    <FieldLabel>Categories</FieldLabel>
                    <OttaSelect
                        mode="multiple"
                        items={categoryItems}
                        value={selectedCategoryItems}
                        onChange={(value) => setSelectedCategoryIds((value as OttaSelectItem[]).map((item) => item.id))}
                        searchable
                        clearable
                        placeholder="Choose categories"
                        emptyMessage="No category by that name"
                        showChips
                    />
                </Field>
                <TagsField
                    tags={allTags}
                    value={selectedTagItems}
                    onChange={setSelectedTagIds}
                    onCreate={
                        canEditVocabulary
                            ? async (input) => (await createTag.mutateAsync(input)) as { id?: string }
                            : undefined
                    }
                />
            </DetailRow>

            <DetailRow
                title="Series"
                answer={
                    selectedSeriesItem
                        ? `${seriesOrder ? `Part ${seriesOrder} of ` : ''}${selectedSeriesItem.name}`
                        : 'On its own'
                }
            >
                <Field>
                    <FieldLabel>Series</FieldLabel>
                    <OttaSelect
                        mode="single"
                        items={seriesItems}
                        value={selectedSeriesItem}
                        onChange={(value) => setSeriesId((value as OttaSelectItem | null)?.id ?? null)}
                        searchable
                        clearable
                        placeholder="Choose a series"
                        emptyMessage="No series by that name"
                    />
                </Field>
                {seriesId && (
                    <Field>
                        <FieldLabel htmlFor="series-part">Part</FieldLabel>
                        <NumberInput
                            id="series-part"
                            min={1}
                            decimalScale={0}
                            value={seriesOrder}
                            onChange={setSeriesOrder}
                            placeholder="1"
                        />
                    </Field>
                )}
            </DetailRow>

            <DetailRow
                title="Search and sharing"
                answer={
                    seoNoIndex
                        ? 'Hidden from search engines'
                        : searchTooLong
                          ? 'Too long, a result will cut it off'
                          : seoTitle || seoDescription
                            ? 'Its own title and description'
                            : 'Uses the title and summary'
                }
                attention={!seoNoIndex && searchTooLong}
            >
                <SearchFields
                    value={{ title: seoTitle, description: seoDescription, keywords: seoKeywords, noIndex: seoNoIndex }}
                    onChange={(changes) => {
                        if (changes.title !== undefined) setSeoTitle(changes.title);
                        if (changes.description !== undefined) setSeoDescription(changes.description);
                        if (changes.keywords !== undefined) setSeoKeywords(changes.keywords);
                        if (changes.noIndex !== undefined) setSeoNoIndex(changes.noIndex);
                    }}
                    fallbackTitle={title}
                    fallbackDescription={excerpt}
                    path={`${addressPrefix}${slug}`}
                />
            </DetailRow>

            <DetailRow
                title="Readers"
                answer={[
                    isProtected ? 'Needs a password' : 'Anyone',
                    allowComments ? 'comments on' : 'comments off',
                    ...(isFeatured ? ['featured'] : []),
                ].join(', ')}
            >
                <SwitchField
                    label="Featured"
                    description="Shown first on the blog."
                    checked={isFeatured}
                    onChange={setIsFeatured}
                />
                <SwitchField label="Comments" checked={allowComments} onChange={setAllowComments} />
                <SwitchField
                    label="Ask for a password"
                    description="Only the title and summary show without it."
                    checked={isProtected}
                    onChange={(next) => {
                        setIsProtected(next);
                        if (!next) setPassword('');
                    }}
                />
                {isProtected && (
                    <>
                        <Field>
                            <FieldLabel htmlFor="postPassword">Password</FieldLabel>
                            <PasswordInput
                                id="postPassword"
                                autoComplete="new-password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder={initialData?.isProtected ? 'Unchanged' : 'Set a password'}
                            />
                            {initialData?.isProtected && (
                                <FieldDescription>Leave it empty to keep the one it has.</FieldDescription>
                            )}
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="passwordHint">Hint</FieldLabel>
                            <Input
                                id="passwordHint"
                                value={passwordHint}
                                onChange={(event) => setPasswordHint(event.target.value)}
                                placeholder="The year we met"
                            />
                            <FieldDescription>Shown to readers on the lock screen.</FieldDescription>
                        </Field>
                    </>
                )}
            </DetailRow>

            <DetailRow title="Kind and language" answer={`${contentTypeLabel(contentType)}, ${languageName(language)}`}>
                <Field>
                    <FieldLabel htmlFor="contentType">Kind</FieldLabel>
                    <NativeSelect
                        id="contentType"
                        value={contentType}
                        onChange={(event) => setContentType(event.target.value as ContentType)}
                        wrapperClassName="w-full"
                        className="w-full"
                    >
                        {Object.keys(CONTENT_TYPES)
                            .filter((value) => value !== 'blurb' && value !== 'photo')
                            .map((value) => (
                                <NativeSelectOption key={value} value={value}>
                                    {contentTypeLabel(value)}
                                </NativeSelectOption>
                            ))}
                    </NativeSelect>
                    <FieldDescription>{CONTENT_TYPES[contentType as ContentType]?.description}</FieldDescription>
                </Field>
                <Field>
                    <FieldLabel htmlFor="postLanguage">Written in</FieldLabel>
                    <NativeSelect
                        id="postLanguage"
                        value={language}
                        onChange={(event) => setLanguage(event.target.value)}
                        wrapperClassName="w-full"
                        className="w-full"
                    >
                        {supportedLanguages.map((item) => (
                            <NativeSelectOption key={item.code} value={item.code}>
                                {item.name}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    <FieldDescription>
                        {supportedLanguages.length < 2
                            ? 'Add languages in Settings to translate it.'
                            : isEditMode
                              ? 'Translations are written from the language menu at the top.'
                              : 'Save it once, then translate it from the top of the page.'}
                    </FieldDescription>
                </Field>
                <Field data-invalid={!originalDate && originalDateInput.trim() ? true : undefined}>
                    <FieldLabel htmlFor="originalDate">First written</FieldLabel>
                    <Input
                        id="originalDate"
                        placeholder="Late May 2010"
                        value={originalDateInput}
                        aria-invalid={!originalDate && originalDateInput.trim() ? true : undefined}
                        onChange={(event) => {
                            setOriginalDateInput(event.target.value);
                            const trimmed = event.target.value.trim();
                            if (!trimmed) {
                                setOriginalDate(null);
                                return;
                            }
                            // Only a date that parses replaces the stored one: half-typed words must not erase it
                            const parsed = parseFuzzyInput(trimmed);
                            if (parsed) setOriginalDate(parsed);
                        }}
                    />
                    {originalDate ? (
                        <FieldDescription>
                            Readers see “{originalDate.label}”. Empty the field to remove it.
                        </FieldDescription>
                    ) : originalDateInput.trim() ? (
                        <FieldError>Not a date yet. Try “May 2010” or “early 1990s”.</FieldError>
                    ) : (
                        <FieldDescription>For older writing. A season or a decade is enough.</FieldDescription>
                    )}
                </Field>
            </DetailRow>

            <DetailRow title="Also posted on" answer={crosspostsAnswer(crossposts)}>
                <CrosspostsField value={crossposts} onChange={setCrossposts} noun="post" />
            </DetailRow>

            <DetailRow
                title="Versions"
                answer={
                    versions.length === 0
                        ? 'This is the first'
                        : versions.length === 1
                          ? '1 earlier version'
                          : `${versions.length} earlier versions`
                }
            >
                <VersionHistory
                    versions={versions}
                    loading={isEditMode && isLoadingVersions}
                    saved={isEditMode}
                    keep={maxVersionsToKeep}
                    onKeepChange={setMaxVersionsToKeep}
                    current={{ title, content: initialData?.content }}
                    heroImage={heroImage}
                    titleClass={reader.title}
                    onRestore={async (version) => {
                        try {
                            await applyVersionToEditor(version);
                        } catch (error) {
                            console.error('Failed to load version:', error);
                        }
                    }}
                    onDelete={handleDeleteVersion}
                />
            </DetailRow>

            <DetailRow
                title="Custom fields"
                answer={metaCount === 0 ? 'None' : metaCount === 1 ? '1 field' : `${metaCount} fields`}
            >
                <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                    Your own data on the post, for themes and plugins to read. The blog itself ignores it.
                </p>
                <JsonEditor
                    value={(meta ?? {}) as JsonValue}
                    onChange={(next) =>
                        setMeta(
                            next && typeof next === 'object' && !Array.isArray(next)
                                ? (next as Record<string, unknown>)
                                : {},
                        )
                    }
                    rootLabel="meta"
                    collapseAtDepth={3}
                />
            </DetailRow>

            {isEditMode && (
                <Button
                    variant="ghost"
                    size="sm"
                    className="-ml-3 mt-4 text-destructive-text hover:text-destructive-text"
                    onClick={() => setDeletePostDialog(true)}
                >
                    <Trash2 className="draw-line" />
                    Delete post
                </Button>
            )}
        </>
    );

    return (
        <>
            <EditorFrame
                heading={isEditMode ? `Edit ${kind}` : `New ${kind}`}
                detailsOpen={detailsOpen}
                onDetailsOpenChange={setDetailsOpen}
                details={details}
                save={
                    isWritingTranslation
                        ? { status: translationSave }
                        : { status: saveStatus, at: initialData?.updatedAt }
                }
                status={
                    <>
                        {!isWritingTranslation && <PostStatusChip status={status} />}
                        {canTranslate && (
                            <div className="relative flex items-center">
                                <Languages
                                    aria-hidden="true"
                                    className="pointer-events-none absolute left-2 z-10 size-4 text-muted-foreground"
                                />
                                <NativeSelect
                                    id="writing-language"
                                    aria-label="Writing language"
                                    value={writingLanguage ?? baseLanguage}
                                    onChange={(event) => changeWritingLanguage(event.target.value)}
                                    className="h-8 max-w-28 truncate border-transparent bg-transparent py-0 pl-8 shadow-none hover:bg-muted sm:max-w-none"
                                >
                                    <NativeSelectOption value={baseLanguage}>
                                        {languageName(baseLanguage)}
                                    </NativeSelectOption>
                                    {supportedLanguages
                                        .filter((item) => item.code !== baseLanguage)
                                        .map((item) => (
                                            <NativeSelectOption key={item.code} value={item.code}>
                                                {item.name}
                                            </NativeSelectOption>
                                        ))}
                                </NativeSelect>
                            </div>
                        )}
                    </>
                }
                tools={
                    <div className={cn('flex items-center gap-1', isWritingTranslation && 'hidden')}>
                        {words !== null && words > 0 && (
                            <span className="mr-3 text-sm tabular-nums text-muted-foreground max-lg:hidden">
                                <RollingNumber value={words.toLocaleString()} /> {words === 1 ? 'word' : 'words'}
                            </span>
                        )}
                        <Popover open={paletteOpen} onOpenChange={setPaletteOpen}>
                            <PopoverTrigger asChild>
                                <Button variant="ghost" size="sm" className="max-sm:hidden">
                                    <Plus className="draw-line" />
                                    Block
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="max-h-[min(34rem,70dvh)] w-80 overflow-y-auto p-3">
                                <BlockPalette
                                    editor={mainEditor.editor}
                                    onInsert={() => {
                                        setTextReplaced(true);
                                        setPaletteOpen(false);
                                    }}
                                />
                            </PopoverContent>
                        </Popover>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            className="max-sm:hidden"
                            onClick={() => mainEditor.undo()}
                            disabled={!mainEditor.canUndo}
                            aria-label="Undo (Ctrl+Z)"
                        >
                            <Undo2 className="draw-line" />
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            className="max-sm:hidden"
                            onClick={() => mainEditor.redo()}
                            disabled={!mainEditor.canRedo}
                            aria-label="Redo (Ctrl+Shift+Z)"
                        >
                            <Redo2 className="draw-line" />
                        </Button>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" aria-label="More">
                                    <Ellipsis />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                {initialData && status === 'published' && (
                                    <>
                                        <DropdownMenuItem asChild>
                                            <a
                                                href={getPublicContentPath(initialData.slug, initialData.contentType)}
                                                target="_blank"
                                                rel="noreferrer"
                                            >
                                                <ExternalLink />
                                                View post
                                            </a>
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                    </>
                                )}
                                <DropdownMenuItem
                                    className="sm:hidden"
                                    disabled={!mainEditor.canUndo}
                                    onClick={() => mainEditor.undo()}
                                >
                                    <Undo2 />
                                    Undo
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    className="sm:hidden"
                                    disabled={!mainEditor.canRedo}
                                    onClick={() => mainEditor.redo()}
                                >
                                    <Redo2 />
                                    Redo
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onClick={async () => {
                                        const md = await mainEditor.exportMarkdown();
                                        downloadText(md ?? '', `${slug || 'post'}.md`);
                                    }}
                                >
                                    <Download />
                                    Download as Markdown
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onClick={async () => {
                                        const json = await mainEditor.exportJSON();
                                        downloadText(json ?? '', `${slug || 'post'}.json`);
                                    }}
                                >
                                    <Download />
                                    Download as JSON
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                }
                actions={
                    <>
                        <div
                            ref={setTranslationActionsTarget}
                            className={isWritingTranslation ? 'flex items-center gap-2' : 'hidden'}
                        />
                        <div className={isWritingTranslation ? 'hidden' : 'flex items-center gap-2'}>
                            <SaveActions
                                status={status}
                                storedStatus={initialData?.status}
                                schedules={schedules}
                                canPublish={canPublish}
                                canSave={!saveDisabled}
                                canPublishNow={!isSaving}
                                onSave={() => void handleSave(false)}
                                onPublish={() => void handleSave(true)}
                            />
                        </div>
                    </>
                }
            >
                {isWritingTranslation && postId && initialData && (
                    <AdminBlogTranslationsPanel
                        key={writingLanguage}
                        postId={postId}
                        basePost={initialData}
                        selectedLanguage={writingLanguage ?? baseLanguage}
                        onDirtyChange={setTranslationDirty}
                        onSaveStatusChange={setTranslationSave}
                        actionsTarget={translationActionsTarget}
                        detailsTarget={translationDetailsTarget}
                        publishNote={canPublish ? undefined : whoPublishesNote()}
                    />
                )}

                {/* Keep the original editors mounted so switching languages preserves their draft. */}
                <BrandScope name="blog" className={cn(reader.page, isWritingTranslation && 'hidden')}>
                    <div className={reader.words}>
                        <TitleField
                            ref={titleRef}
                            value={title}
                            onValueChange={(next) => {
                                handleTitleChange(next);
                                setTitleError(null);
                            }}
                            onBlur={handleTitleBlur}
                            onDone={() => focusText(mainEditor.editorRef.current)}
                            error={titleError}
                            className={reader.title}
                        />
                        <LeadField
                            value={excerpt}
                            onChange={(event) => setExcerpt(event.target.value)}
                            aria-label="Summary"
                            placeholder="A summary, or let the first lines stand in"
                            className={cn(reader.lead, 'mt-5')}
                        />
                        <div className="mt-6">
                            <AddressField
                                value={slug}
                                onChange={(next) => {
                                    slugCheckSequence.current++;
                                    setSlug(next);
                                    setSlugStatus('idle');
                                }}
                                onBlur={handleSlugBlur}
                                prefix={addressPrefix}
                                status={slugStatus}
                                error={slugError}
                            />
                        </div>
                    </div>
                    <div className={heroImage ? 'mt-10' : cn(reader.words, 'mt-1')}>
                        <CoverField
                            value={heroImage}
                            onChange={setHeroImage}
                            onPick={handleHeroMediaSelect}
                            onFile={handleHeroFile}
                            onAddress={handleHeroAddress}
                            uploading={isUploadingHero}
                        />
                    </div>

                    <div className={reader.words}>
                        {/* The canvas hangs its + and grip in the margin, so the text lines up with the title */}
                        <div
                            ref={mainEditor.editorRef}
                            data-slot="writing-canvas"
                            onClick={(event) => {
                                // The empty page under the last line is still the page
                                if (event.target === event.currentTarget) focusText(event.currentTarget, 'last');
                            }}
                            className={cn(
                                reader.canvas,
                                'min-h-[40vh] cursor-text min-[651px]:-ml-14',
                                heroImage ? 'mt-10' : 'mt-8',
                            )}
                        />

                        <section aria-labelledby="footnotes-title" className="border-t pt-6">
                            <h2
                                id="footnotes-title"
                                className="mb-3 font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]"
                            >
                                Footnotes
                            </h2>
                            <div
                                ref={footnotesEditor.editorRef}
                                className="text-muted-foreground [--oe-end:1.5rem] [--oe-flow:0.875rem] [--oe-leading:1.65] [--oe-text:0.875rem] min-[651px]:-ml-14"
                            />
                        </section>

                        <section
                            aria-labelledby="notes-title"
                            className="mt-10 rounded-lg border border-dashed border-input px-5 py-4 min-[651px]:-mx-5"
                        >
                            <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
                                <h2
                                    id="notes-title"
                                    className="font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]"
                                >
                                    Private notes
                                </h2>
                                <p className="text-[0.8125rem] text-muted-foreground">Never shown to readers.</p>
                            </div>
                            <div
                                ref={notesEditor.editorRef}
                                className="[--oe-end:1.5rem] [--oe-flow:0.875rem] [--oe-leading:1.65] [--oe-text:0.9375rem] min-[651px]:-ml-14"
                            />
                        </section>
                    </div>
                </BrandScope>
            </EditorFrame>

            <ConfirmDialog
                open={pendingWritingLanguage !== null}
                title="Leave this translation?"
                description="It has changes that are not saved. Save them first, or drop them and switch."
                tone="unsaved-changes"
                primaryActionText="Drop them and switch"
                secondaryActionText="Keep editing"
                onConfirm={() => {
                    setTranslationDirty(false);
                    setWritingLanguage(pendingWritingLanguage === baseLanguage ? null : pendingWritingLanguage);
                    setPendingWritingLanguage(null);
                }}
                onCancel={() => setPendingWritingLanguage(null)}
            />

            <ConfirmDialog
                open={deletePostDialog}
                onOpenChange={setDeletePostDialog}
                title="Delete this post?"
                description={`“${title || 'Untitled'}” goes, with its translations. This cannot be undone.`}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={handleDeletePost}
                confirmProps={{ disabled: deletePost.isPending }}
                cancelProps={{ disabled: deletePost.isPending }}
            />

            {/* Unsaved changes — navigation blocker dialog */}
            <UnsavedChangesDialog blocker={blocker} />

            <AlertDialog open={alertDialog.open} onOpenChange={(open) => !open && dismissAlertDialog()}>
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
        </>
    );
}
