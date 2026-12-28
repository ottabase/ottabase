/**
 * Telling a story in photographs. The album is the page: one frame is open under the title with its caption where the
 * reader will find it, and the rest wait in a strip below, in the order they will be seen.
 */
import { cleanCrossposts, CrosspostsField, crosspostsAnswer, crosspostsKey } from '@/components/editor/CrosspostsField';
import { LengthLine, PublishFields, SwitchField, TagsField } from '@/components/editor/EditorFields';
import {
    DetailRow,
    DetailSection,
    EditorFrame,
    TitleField,
    useDetailsPanel,
    useSaveShortcut,
    type SaveStatus,
    LeadField,
} from '@/components/editor/EditorFrame';
import { SaveActions } from '@/components/editor/SaveActions';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { moveItem, useReorder, useSlideOnReorder } from '@/components/editor/useReorder';
import { MediaPickerDialog } from '@/components/media-library/MediaPickerDialog';
import { blogPostHooks } from '@/hooks/blogHooks';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { useSession } from '@/lib/auth';
import { useBlogStudio } from '@/ottabase/blog/studio';
import type { MediaSelectionPayload } from '@ottabase/medialibrary';
import {
    createPhotoJournalTitle,
    imageIdentity,
    PHOTO_JOURNAL_MAX_ITEMS,
    PHOTO_JOURNAL_NOTE_MAX_LENGTH,
    type PhotoJournalItem,
    type PostCrosspost,
    type PostStatus,
} from '@ottabase/ottablog';
import { PhotoJournalRenderer } from '@ottabase/ottablog/renderer';
import {
    MediaGalleryTool,
    MediaLibraryTool,
    useOttaEditor,
    type BlockToolConstructable,
    type OutputData,
    type ToolSettings,
} from '@ottabase/ottaeditor';
import { useApiMutation } from '@ottabase/ottaorm/client';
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
    Field,
    FieldDescription,
    FieldLabel,
    Input,
    Popover,
    PopoverContent,
    PopoverTrigger,
    Textarea,
} from '@ottabase/ui';
import { fileUrl } from '@ottabase/utils/media';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, ExternalLink, Images, Link2, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { getPublicContentPath, useBlogSurface } from './blogAdminPaths';
import { photoFromPick, PRIVATE_IMAGE_MESSAGE, typedImageAddress } from './blogImages';
import { useCanEditBlogVocabulary, useCanPublishBlogPosts, whoPublishesNote } from './blogVocabulary';
import { fromLocalInput, toLocalInput } from './dateInputs';
import { PostStatusChip } from './postKind';
import { readerType } from './readerType';
import { tagsMissedMessage, usePostTags } from './usePostTags';
import { saveProblem } from './saveProblem';

export interface PhotoJournalEditorPost {
    id: string;
    title: string;
    slug: string;
    photoNote: string | null;
    photoAlbum: PhotoJournalItem[] | null;
    content: OutputData | null;
    crossposts: PostCrosspost[] | null;
    status: PostStatus;
    allowComments: boolean;
    isFeatured: boolean;
    publishAt: number | null;
    publishedAt: number | null;
    updatedAt?: number;
    authorId: string | null;
    author?: { id: string; name: string | null; image: string | null } | null;
}

interface PhotoJournalPayload {
    title: string | null;
    note: string | null;
    photos: PhotoJournalItem[];
    /** Omitted entirely when the editor could not be read, which the API treats as unchanged. */
    content?: OutputData | null;
    crossposts: PostCrosspost[];
    status: PostStatus;
    allowComments: boolean;
    isFeatured: boolean;
    publishAt: number | null;
}

/**
 * The album is the opener and the SEO photo list; this editor is the story under it. It gets the
 * same tools as the article editor, so a journal alternates prose with its own galleries instead
 * of needing a second block system.
 */
const JOURNAL_BODY_EDITOR_CONFIG = {
    defaultPlugins: 'all' as const,
    placeholder: 'What happened between these frames',
    minHeight: 120,
    additionalPlugins: [
        {
            name: 'mediaLibrary',
            tool: MediaLibraryTool as unknown as BlockToolConstructable,
            config: {} as ToolSettings,
        },
        {
            name: 'mediaGallery',
            tool: MediaGalleryTool as unknown as BlockToolConstructable,
            config: {} as ToolSettings,
        },
    ],
};

function dateInputValue(value: number | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

export function AdminPhotoJournalEditor({ initialData }: { initialData?: PhotoJournalEditorPost }) {
    useBlogStudio();
    const surface = useBlogSurface();
    const canPublish = useCanPublishBlogPosts();
    const canEditVocabulary = useCanEditBlogVocabulary();
    const navigate = useNavigate();
    const { user } = useSession();
    const [title, setTitle] = useState(initialData?.title ?? '');
    const [note, setNote] = useState(initialData?.photoNote ?? '');
    const [photos, setPhotos] = useState<PhotoJournalItem[]>(initialData?.photoAlbum ?? []);
    const [crossposts, setCrossposts] = useState<PostCrosspost[]>(initialData?.crossposts ?? []);
    const [status, setStatus] = useState<PostStatus>(initialData?.status ?? 'draft');
    const [allowComments, setAllowComments] = useState(initialData?.allowComments ?? true);
    const [isFeatured, setIsFeatured] = useState(initialData?.isFeatured ?? false);
    const [publishAt, setPublishAt] = useState(toLocalInput(initialData?.publishAt));
    const [detailsOpen, setDetailsOpen] = useDetailsPanel();
    const [openId, setOpenId] = useState<string | null>(initialData?.photoAlbum?.[0]?.id ?? null);
    const [saving, setSaving] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const [libraryOpen, setLibraryOpen] = useState(false);
    const [photoAddress, setPhotoAddress] = useState('');
    const [addressError, setAddressError] = useState(false);
    const stripRef = useRef<HTMLDivElement>(null);
    const tags = usePostTags(initialData?.id);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [alert, setAlert] = useState({ open: false, title: '', message: '' });
    const [pendingSavedPostId, setPendingSavedPostId] = useState<string | null>(null);

    const createPhotoJournal = useApiMutation<PhotoJournalEditorPost, PhotoJournalPayload>({
        endpoint: '/api/blog/photo-journals',
        method: 'POST',
        invalidateEntities: ['posts'],
    });
    const updatePhotoJournal = useApiMutation<PhotoJournalEditorPost, PhotoJournalPayload & { id: string }>({
        endpoint: (variables) => `/api/blog/photo-journals/${encodeURIComponent(variables.id)}`,
        method: 'PATCH',
        invalidateEntities: ['posts'],
    });
    const deletePost = blogPostHooks.useDelete();
    const bodyEditor = useOttaEditor({ ...JOURNAL_BODY_EDITOR_CONFIG, data: initialData?.content ?? undefined });

    // Compared with what was last saved, not with the stored journal: writing goes on while a save is under way
    const keyOf = (forStatus: PostStatus) =>
        JSON.stringify([
            title,
            note,
            photos,
            crosspostsKey(crossposts),
            forStatus,
            allowComments,
            isFeatured,
            publishAt,
        ]);
    const [savedKey, setSavedKey] = useState(() => keyOf(status));
    // Reading the story clears the editor's "unsaved" flag, so a save that then fails is remembered here
    const isDirty = keyOf(status) !== savedKey || tags.dirty || bodyEditor.hasUnsavedChanges || saveFailed;
    const { blocker, allowNavigateRef } = useEditorLeaveGuard(isDirty);

    const setPhoto = (id: string, changes: Partial<PhotoJournalItem>) => {
        setPhotos((current) => current.map((photo) => (photo.id === id ? { ...photo, ...changes } : photo)));
    };

    const move = (from: number, to: number) => setPhotos((current) => moveItem(current, from, to));
    const { itemProps, dragging } = useReorder((from, to) =>
        setPhotos((current) =>
            moveItem(
                current,
                current.findIndex((photo) => photo.id === from),
                current.findIndex((photo) => photo.id === to),
            ),
        ),
    );
    useSlideOnReorder(stripRef, photos.map((photo) => photo.id).join());

    const openIndex = Math.max(
        0,
        photos.findIndex((photo) => photo.id === openId),
    );
    const openPhoto = photos.at(openIndex);

    const removePhoto = (index: number) => {
        // The frame that takes its place opens, so removing several is the same press again
        setOpenId((photos[index + 1] ?? photos[index - 1])?.id ?? null);
        setPhotos((current) => current.filter((_, at) => at !== index));
    };

    const appendPhotos = (incoming: PhotoJournalItem[]) => {
        // Seeded from the album, then GROWN as each photograph is accepted — otherwise one selection
        // containing the same photo twice is filtered here so the model never receives a duplicate.
        // validatePhotoJournalItems rejects them as well, avoiding a mismatch between editor and DB.
        // Keep the two identity namespaces separate, matching validatePhotoJournalItems: an
        // app-local photo ID can legitimately equal a different photograph's file id.
        const seenIds = new Set(photos.map((photo) => photo.id));
        const seenImages = new Set(photos.map((photo) => imageIdentity(photo.image)));
        const unique = incoming.filter((photo) => {
            const identity = imageIdentity(photo.image);
            if (seenIds.has(photo.id) || seenImages.has(identity)) return false;
            seenIds.add(photo.id);
            seenImages.add(identity);
            return true;
        });
        const available = PHOTO_JOURNAL_MAX_ITEMS - photos.length;
        const added = unique.slice(0, available);
        setPhotos((current) => [...current, ...added]);
        if (added[0]) setOpenId(added[0].id);
        setLibraryOpen(false);
        if (unique.length > available) {
            setAlert({
                open: true,
                title: 'The album is full',
                message: `A photo journal holds ${PHOTO_JOURNAL_MAX_ITEMS} photographs. The first ${available} you chose were added.`,
            });
        }
    };

    // A pick is stored as its file, never its URL; a private one cannot be shown in a post.
    const addPhotos = (items: MediaSelectionPayload[]) => {
        const picked = items.map(photoFromPick);
        const publicPhotos = picked.filter((photo): photo is PhotoJournalItem => photo !== null);
        appendPhotos(publicPhotos);
        if (publicPhotos.length < picked.length) {
            setAlert({ open: true, title: 'Private file', message: PRIVATE_IMAGE_MESSAGE });
        }
    };

    // A typed address is an outside photograph, kept as typed.
    const addPhotoAddress = () => {
        const address = typedImageAddress(photoAddress);
        if (!address) {
            setAddressError(true);
            return;
        }
        appendPhotos([
            {
                id: crypto.randomUUID(),
                image: address,
                title: null,
                alt: null,
                caption: null,
                location: null,
                takenAt: null,
            },
        ]);
        setPhotoAddress('');
    };

    const handleSave = async (publishNow: boolean) => {
        if (photos.length === 0 || photos.length > PHOTO_JOURNAL_MAX_ITEMS) {
            setAlert({
                open: true,
                title: 'No photographs yet',
                message: 'A photo journal starts with at least one. Add it, then save.',
            });
            return;
        }
        if (note.length > PHOTO_JOURNAL_NOTE_MAX_LENGTH) {
            setAlert({
                open: true,
                title: 'The field note is too long',
                message: `It holds ${PHOTO_JOURNAL_NOTE_MAX_LENGTH.toLocaleString()} characters. Move the rest into the story below the photographs.`,
            });
            return;
        }

        const resolvedStatus = publishNow ? 'published' : status;
        const publishAtValue = fromLocalInput(publishAt);
        if (resolvedStatus === 'scheduled' && publishAtValue === null) {
            setDetailsOpen(true);
            setAlert({ open: true, title: 'Pick a time', message: 'A scheduled journal needs a date and a time.' });
            return;
        }

        setSaving(true);
        // `save()` returns null for two very different reasons, and they need opposite handling.
        //
        // Not ready yet: the author cannot have edited a body that never mounted, so omit `content`
        // and let the model's "absent means unchanged" keep whatever is stored.
        //
        // Ready but null: its save threw. There may be unsaved work in there, and writing null would
        // erase the stored story while carrying on as though the save succeeded — the author would
        // be navigated away having silently lost both. Stop and say so instead.
        //
        // Ready and empty returns `{ blocks: [] }`, which still clears the body as it should.
        let body: OutputData | null = null;
        if (bodyEditor.isReady) {
            body = await bodyEditor.save();
            if (!body) {
                setSaving(false);
                setSaveFailed(true);
                setAlert({
                    open: true,
                    title: 'The story could not be read',
                    message: 'Nothing was saved. Copy your recent changes, reload the page and try again.',
                });
                return;
            }
        }
        const payload: PhotoJournalPayload = {
            title: title.trim() || null,
            note: note.trim() || null,
            photos,
            ...(body ? { content: body.blocks.length ? body : null } : {}),
            crossposts: cleanCrossposts(crossposts),
            status: resolvedStatus,
            allowComments,
            isFeatured,
            publishAt: resolvedStatus === 'scheduled' ? publishAtValue : null,
        };

        try {
            const saved = initialData
                ? await updatePhotoJournal.mutateAsync({ id: initialData.id, ...payload })
                : await createPhotoJournal.mutateAsync(payload);
            setStatus(resolvedStatus);
            setSavedKey(keyOf(resolvedStatus));
            setSaveFailed(false);
            /*
             * The journal and its tag links are separate writes, and only the first one is unsafe to
             * repeat. `Promise.all` used to reject the whole save on any tag failure, so a journal
             * that HAD been created reported "could not save" — and the obvious retry created a
             * second journal. allSettled keeps the two failure domains apart: the post is saved, the
             * tags are reconciled best-effort, and the author is told exactly which half missed.
             *
             * ponytail: reporting, not repair. Real atomicity needs a server endpoint that owns the
             * post and its links in one request — worth building when tag writes actually start
             * failing, not before.
             */
            const tagFailures = await tags.sync(saved.id);
            if (tagFailures > 0) {
                // A newly-created journal must become an edit before another save is possible, but
                // navigate only after the author has seen this result; component-local alerts do
                // not survive a create -> edit route change.
                if (!initialData) setPendingSavedPostId(saved.id);
                setAlert({
                    open: true,
                    title: 'Saved, but the tags did not all stick',
                    message: tagsMissedMessage('photo journal', tagFailures),
                });
                return;
            }
            // Publishing is the end of a journal; saving is a pause in one
            if (publishNow) {
                allowNavigateRef.current = true;
                navigate({ to: surface.contentPath });
            } else if (!initialData) {
                allowNavigateRef.current = true;
                navigate({ to: surface.editPath(saved.id) });
            }
        } catch (error) {
            setSaveFailed(true);
            const problem = saveProblem(error);
            if (problem) setAlert({ open: true, ...problem });
        } finally {
            setSaving(false);
        }
    };

    const dismissAlert = () => {
        setAlert((current) => ({ ...current, open: false }));
        if (!pendingSavedPostId) return;
        const savedPostId = pendingSavedPostId;
        setPendingSavedPostId(null);
        allowNavigateRef.current = true;
        navigate({ to: surface.editPath(savedPostId) });
    };

    const handleDelete = async () => {
        if (!initialData) return;
        try {
            await deletePost.mutateAsync(initialData.id);
            allowNavigateRef.current = true;
            navigate({ to: surface.contentPath });
        } catch (error) {
            setAlert({
                open: true,
                title: 'The photo journal was not deleted',
                message: error instanceof Error ? error.message : 'Try again in a moment.',
            });
        } finally {
            setDeleteOpen(false);
        }
    };

    const saveStatus: SaveStatus = saving
        ? 'saving'
        : saveFailed
          ? 'failed'
          : isDirty
            ? 'dirty'
            : initialData
              ? 'saved'
              : 'new';
    const reader = readerType();
    const canSave = !saving && isDirty;
    useSaveShortcut(() => void handleSave(false), canSave);
    const full = photos.length >= PHOTO_JOURNAL_MAX_ITEMS;
    const openUrl = openPhoto ? sanitizeUrl(fileUrl(openPhoto.image, 'full')) : '#';

    const addressForm = (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={full}>
                    <Link2 className="draw-line" />
                    From a link
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)]">
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        addPhotoAddress();
                    }}
                >
                    <Field data-invalid={addressError ? true : undefined}>
                        <FieldLabel htmlFor="photo-address">Image address</FieldLabel>
                        <div className="flex gap-2">
                            <Input
                                id="photo-address"
                                inputMode="url"
                                value={photoAddress}
                                aria-invalid={addressError ? true : undefined}
                                onChange={(event) => {
                                    setPhotoAddress(event.target.value);
                                    setAddressError(false);
                                }}
                                placeholder="https://example.com/photo.jpg"
                            />
                            <Button type="submit" variant="outline" disabled={!photoAddress.trim() || full}>
                                Add
                            </Button>
                        </div>
                        <FieldDescription className={addressError ? 'text-destructive-text' : undefined}>
                            {addressError
                                ? 'Start it with https:// so the page can show it.'
                                : 'The picture stays where it is. Only its address is kept.'}
                        </FieldDescription>
                    </Field>
                </form>
            </PopoverContent>
        </Popover>
    );

    return (
        <>
            <EditorFrame
                heading={initialData ? 'Edit photo journal' : 'New photo journal'}
                status={<PostStatusChip status={status} />}
                save={{ status: saveStatus, at: initialData?.updatedAt }}
                detailsOpen={detailsOpen}
                onDetailsOpenChange={setDetailsOpen}
                tools={
                    initialData?.status === 'published' ? (
                        <Button variant="ghost" size="icon-sm" asChild>
                            <a
                                href={getPublicContentPath(initialData.slug, 'photo')}
                                target="_blank"
                                rel="noreferrer"
                                aria-label="View photo journal"
                            >
                                <ExternalLink className="draw-line" />
                            </a>
                        </Button>
                    ) : undefined
                }
                actions={
                    <SaveActions
                        status={status}
                        storedStatus={initialData?.status}
                        schedules={canPublish && status === 'scheduled'}
                        canPublish={canPublish}
                        canSave={canSave}
                        canPublishNow={!saving && photos.length > 0}
                        onSave={() => void handleSave(false)}
                        onPublish={() => void handleSave(true)}
                    />
                }
                details={
                    <>
                        <DetailSection title="Publishing">
                            <PublishFields
                                status={status}
                                onStatusChange={setStatus}
                                canPublish={canPublish}
                                storedStatus={initialData?.status}
                                publishAt={publishAt}
                                onPublishAtChange={setPublishAt}
                                note={canPublish ? undefined : whoPublishesNote()}
                            />
                            <SwitchField
                                label="Featured"
                                description="Shown first on the blog."
                                checked={isFeatured}
                                onChange={setIsFeatured}
                            />
                            <SwitchField label="Comments" checked={allowComments} onChange={setAllowComments} />
                        </DetailSection>
                        <DetailRow
                            title="Topics"
                            answer={tags.selected.map((tag) => tag.name).join(', ') || 'None yet'}
                        >
                            <TagsField
                                tags={tags.tags}
                                value={tags.selected}
                                onChange={tags.setSelectedIds}
                                onCreate={canEditVocabulary ? tags.create : undefined}
                            />
                        </DetailRow>
                        <DetailRow title="Also posted on" answer={crosspostsAnswer(crossposts)}>
                            <CrosspostsField value={crossposts} onChange={setCrossposts} noun="journal" />
                        </DetailRow>
                        {initialData && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="-ml-3 mt-4 text-destructive-text hover:text-destructive-text"
                                onClick={() => setDeleteOpen(true)}
                            >
                                <Trash2 className="draw-line" />
                                Delete photo journal
                            </Button>
                        )}
                    </>
                }
            >
                <BrandScope name="blog" className={cn(reader.page, 'flex flex-col')}>
                    <TitleField
                        value={title}
                        onValueChange={setTitle}
                        maxLength={180}
                        placeholder="Title, or none"
                        className={reader.title}
                        onDone={() => document.getElementById('field-note')?.focus()}
                    />
                    <LeadField
                        id="field-note"
                        aria-label="Field note"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        maxLength={PHOTO_JOURNAL_NOTE_MAX_LENGTH + 1}
                        placeholder="The rain emptied the streets just before blue hour."
                        className={cn(reader.lead, 'mt-5')}
                    />
                    {note.length > PHOTO_JOURNAL_NOTE_MAX_LENGTH * 0.8 && (
                        <div className="mt-3">
                            <LengthLine length={note.length} max={PHOTO_JOURNAL_NOTE_MAX_LENGTH} />
                        </div>
                    )}

                    <section aria-label="Photographs" className="mt-9">
                        {openPhoto ? (
                            <>
                                <figure key={openPhoto.id}>
                                    <div className="relative grid min-h-60 place-items-center overflow-hidden rounded-lg bg-muted">
                                        {openUrl === '#' ? (
                                            <span className="text-sm text-muted-foreground">No picture to show</span>
                                        ) : (
                                            <img
                                                src={openUrl}
                                                alt={openPhoto.alt ?? ''}
                                                className="max-h-[36rem] w-full object-contain"
                                            />
                                        )}
                                        {openIndex === 0 && (
                                            <span className="absolute left-3 top-3 rounded-full bg-popover px-2.5 py-1 text-xs font-medium shadow-sm">
                                                Cover
                                            </span>
                                        )}
                                    </div>
                                    <Textarea
                                        id={`photo-caption-${openPhoto.id}`}
                                        aria-label={`Caption, frame ${openIndex + 1}`}
                                        value={openPhoto.caption ?? ''}
                                        maxLength={600}
                                        rows={1}
                                        onChange={(event) =>
                                            setPhoto(openPhoto.id, { caption: event.target.value || null })
                                        }
                                        placeholder="Add a caption, or let it be quiet"
                                        className="mt-3 min-h-0 resize-none rounded-none border-0 bg-transparent p-0 text-[0.9375rem] leading-relaxed shadow-none [field-sizing:content] focus:border-transparent focus:shadow-none"
                                    />
                                </figure>

                                <div
                                    role="group"
                                    aria-label={`Frame ${openIndex + 1} of ${photos.length}`}
                                    className="mt-5 grid gap-5 sm:grid-cols-[1fr_11rem_10rem]"
                                >
                                    <Field>
                                        <FieldLabel htmlFor={`photo-alt-${openPhoto.id}`}>Alt text</FieldLabel>
                                        <Input
                                            id={`photo-alt-${openPhoto.id}`}
                                            value={openPhoto.alt ?? ''}
                                            maxLength={300}
                                            onChange={(event) =>
                                                setPhoto(openPhoto.id, { alt: event.target.value || null })
                                            }
                                            placeholder="What someone who cannot see it should know"
                                        />
                                    </Field>
                                    <Field>
                                        <FieldLabel htmlFor={`photo-location-${openPhoto.id}`}>Place</FieldLabel>
                                        <Input
                                            id={`photo-location-${openPhoto.id}`}
                                            value={openPhoto.location ?? ''}
                                            maxLength={180}
                                            onChange={(event) =>
                                                setPhoto(openPhoto.id, { location: event.target.value || null })
                                            }
                                            placeholder="Kyoto, Japan"
                                        />
                                    </Field>
                                    <Field>
                                        <FieldLabel htmlFor={`photo-date-${openPhoto.id}`}>Taken on</FieldLabel>
                                        <Input
                                            id={`photo-date-${openPhoto.id}`}
                                            type="date"
                                            value={dateInputValue(openPhoto.takenAt)}
                                            onChange={(event) =>
                                                setPhoto(openPhoto.id, {
                                                    takenAt: event.target.value
                                                        ? Date.parse(`${event.target.value}T12:00:00.000Z`)
                                                        : null,
                                                })
                                            }
                                        />
                                    </Field>
                                </div>

                                <div className="mt-8 flex flex-wrap items-center gap-x-1 gap-y-2 border-t pt-4">
                                    <p className="mr-auto text-sm text-muted-foreground">
                                        <span className="font-medium tabular-nums text-foreground">
                                            {openIndex + 1}
                                        </span>{' '}
                                        of <span className="tabular-nums">{photos.length}</span>
                                        <span className="max-sm:hidden">
                                            {photos.length > 1 && '. Drag them into the order they should be seen.'}
                                        </span>
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        disabled={openIndex === 0}
                                        onClick={() => move(openIndex, openIndex - 1)}
                                        aria-label="Move this frame earlier"
                                    >
                                        <ChevronLeft />
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        disabled={openIndex === photos.length - 1}
                                        onClick={() => move(openIndex, openIndex + 1)}
                                        aria-label="Move this frame later"
                                    >
                                        <ChevronRight />
                                    </Button>
                                    {openIndex > 0 && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => move(openIndex, 0)}
                                        >
                                            Make it the cover
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        onClick={() => removePhoto(openIndex)}
                                        aria-label="Take this frame out"
                                    >
                                        <Trash2 className="draw-line" />
                                    </Button>
                                </div>

                                <div
                                    ref={stripRef}
                                    role="listbox"
                                    aria-label="Frames, in order"
                                    aria-orientation="horizontal"
                                    className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2.5"
                                    onKeyDown={(event) => {
                                        const step =
                                            event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                                        const target = photos[openIndex + step];
                                        if (!step || !target) return;
                                        event.preventDefault();
                                        if (event.altKey) return move(openIndex, openIndex + step);
                                        setOpenId(target.id);
                                        event.currentTarget
                                            .querySelector<HTMLElement>(`[data-order-id="${CSS.escape(target.id)}"]`)
                                            ?.focus();
                                    }}
                                >
                                    {photos.map((photo, index) => {
                                        const url = sanitizeUrl(fileUrl(photo.image, 'thumb'));
                                        const open = photo.id === openPhoto.id;
                                        return (
                                            <button
                                                key={photo.id}
                                                type="button"
                                                role="option"
                                                aria-selected={open}
                                                aria-label={`Frame ${index + 1}${photo.caption || photo.alt ? `, ${photo.caption || photo.alt}` : ''}`}
                                                tabIndex={open ? 0 : -1}
                                                onClick={() => setOpenId(photo.id)}
                                                {...itemProps(photo.id)}
                                                className={cn(
                                                    'relative aspect-square cursor-grab overflow-hidden rounded-md bg-muted outline-2 outline-offset-2 outline-transparent transition-[outline-color,opacity,scale] duration-normal ease-theme active:cursor-grabbing',
                                                    open ? 'outline-primary' : 'hover:outline-input',
                                                    'focus-visible:outline-ring',
                                                    dragging === photo.id && 'scale-95 opacity-50',
                                                )}
                                            >
                                                {url !== '#' && (
                                                    <img
                                                        src={url}
                                                        alt=""
                                                        draggable={false}
                                                        className="size-full object-cover"
                                                    />
                                                )}
                                                {!photo.alt && (
                                                    <span
                                                        title="No alt text yet"
                                                        className="absolute bottom-1.5 right-1.5 size-2 rounded-full bg-warning shadow-[0_0_0_2px_hsl(var(--card))]"
                                                    />
                                                )}
                                            </button>
                                        );
                                    })}
                                    {!full && (
                                        <button
                                            type="button"
                                            onClick={() => setLibraryOpen(true)}
                                            aria-label="Add photographs"
                                            className="grid aspect-square place-items-center rounded-md border border-dashed border-input text-muted-foreground transition-colors duration-normal ease-theme hover:border-primary hover:bg-accent hover:text-accent-foreground"
                                        >
                                            <Plus className="draw-line size-5" />
                                        </button>
                                    )}
                                </div>
                                <div className="mt-2 flex">{!full && <div className="-ml-3">{addressForm}</div>}</div>
                            </>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setLibraryOpen(true)}
                                    className="group/add flex min-h-72 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input px-6 text-center transition-colors duration-normal ease-theme hover:border-primary hover:bg-accent"
                                >
                                    <Images
                                        className="draw-line mb-3 size-7 text-muted-foreground group-hover/add:text-accent-foreground"
                                        strokeWidth={1.5}
                                    />
                                    <span className="font-medium">Choose the photographs</span>
                                    <span className="text-sm text-muted-foreground">
                                        Up to {PHOTO_JOURNAL_MAX_ITEMS}. The first one is the cover.
                                    </span>
                                </button>
                                <div className="-ml-3 mt-2 flex">{addressForm}</div>
                            </>
                        )}
                    </section>

                    <section aria-labelledby="journal-story" className={cn(reader.words, 'mt-10 border-t pt-6')}>
                        <h2 id="journal-story" className="font-heading text-base font-semibold tracking-[-0.02em]">
                            The story
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Optional. It runs under the album, with room for more pictures between the words.
                        </p>
                        <div
                            ref={bodyEditor.editorRef}
                            className={cn(reader.canvas, 'mt-6 min-h-32 [--oe-end:3rem] min-[651px]:-ml-14')}
                        />
                    </section>

                    {photos.length > 0 && (
                        <section aria-labelledby="journal-preview" className="mt-10 border-t pt-6">
                            <h2
                                id="journal-preview"
                                className="mb-6 font-heading text-base font-semibold tracking-[-0.02em] text-muted-foreground"
                            >
                                In the timeline
                            </h2>
                            <PhotoJournalRenderer
                                variant="timeline"
                                disableHooks
                                post={{
                                    id: initialData?.id ?? 'preview',
                                    // As typed: `createPhotoJournalTitle` refuses a title that is still too
                                    // short, which is for saving to say.
                                    title: title.trim() || createPhotoJournalTitle(null, photos[0]),
                                    slug: initialData?.slug ?? 'preview',
                                    photoNote: note.trim() || null,
                                    photoAlbum: photos,
                                    crossposts: cleanCrossposts(crossposts),
                                    contentType: 'photo',
                                    status,
                                    authorId: initialData?.authorId ?? user?.id ?? null,
                                    author:
                                        initialData?.author ??
                                        (user
                                            ? { id: user.id, name: user.name ?? null, image: user.image ?? null }
                                            : null),
                                    publishedAt: initialData?.publishedAt ?? Date.now(),
                                }}
                            />
                        </section>
                    )}
                </BrandScope>
            </EditorFrame>

            <MediaPickerDialog
                open={libraryOpen}
                onOpenChange={setLibraryOpen}
                title="Choose photographs"
                description="Pick them in the order they should be seen. You can move them later."
                emptyTitle="No photographs yet"
                emptyDescription="Upload the first ones for this journal."
                acceptKinds={['image']}
                allowMultiselect
                allowDelete={false}
                confirmLabel="Add to the journal"
                onSelectItem={(item) => addPhotos([item])}
                onSelectItems={addPhotos}
            />

            <ConfirmDialog
                open={deleteOpen}
                title="Delete this photo journal?"
                description="The journal goes. Its photographs stay in the media library. This cannot be undone."
                tone="destructive"
                primaryActionText="Delete"
                secondaryActionText="Cancel"
                onConfirm={() => void handleDelete()}
                onCancel={() => setDeleteOpen(false)}
            />
            <UnsavedChangesDialog blocker={blocker} />
            <AlertDialog open={alert.open} onOpenChange={(open) => !open && dismissAlert()}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{alert.title}</AlertDialogTitle>
                        <AlertDialogDescription>{alert.message}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction>OK</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
