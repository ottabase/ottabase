/**
 * Writing a thought: a few lines with no title. The page is one field in the type the timeline uses, and under it the
 * thought as it will sit in the timeline.
 */
import { cleanCrossposts, CrosspostsField, crosspostsAnswer, crosspostsKey } from '@/components/editor/CrosspostsField';
import { LengthLine, PublishFields, SwitchField, TagsField } from '@/components/editor/EditorFields';
import {
    DetailRow,
    DetailSection,
    EditorFrame,
    useDetailsPanel,
    useSaveShortcut,
    type SaveStatus,
} from '@/components/editor/EditorFrame';
import { SaveActions } from '@/components/editor/SaveActions';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { blogPostHooks } from '@/hooks/blogHooks';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { useSession } from '@/lib/auth';
import { useBlogStudio } from '@/ottabase/blog/studio';
import { BLURB_MAX_LENGTH, createBlurbTitle, type PostCrosspost, type PostStatus } from '@ottabase/ottablog';
import { BlurbRenderer } from '@ottabase/ottablog/renderer';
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
    ConfirmDialog,
} from '@ottabase/ui';
import { useNavigate } from '@tanstack/react-router';
import { ExternalLink, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { getPublicContentPath, useBlogSurface } from './blogAdminPaths';
import { useCanEditBlogVocabulary, useCanPublishBlogPosts, whoPublishesNote } from './blogVocabulary';
import { fromLocalInput, toLocalInput } from './dateInputs';
import { PostStatusChip } from './postKind';
import { tagsMissedMessage, usePostTags } from './usePostTags';
import { saveProblem } from './saveProblem';

export interface BlurbEditorPost {
    id: string;
    title: string;
    slug: string;
    blurbText: string | null;
    crossposts: PostCrosspost[] | null;
    excerpt: string | null;
    status: PostStatus;
    allowComments: boolean;
    publishAt: number | null;
    publishedAt: number | null;
    createdAt: number;
    updatedAt?: number;
    authorId: string | null;
    author?: { id: string; name: string | null; image: string | null } | null;
}

interface BlurbPayload {
    text: string;
    crossposts: PostCrosspost[];
    status: PostStatus;
    allowComments: boolean;
    publishAt: number | null;
}

export function AdminBlurbEditor({ initialData }: { initialData?: BlurbEditorPost }) {
    useBlogStudio();
    const surface = useBlogSurface();
    const canPublish = useCanPublishBlogPosts();
    const canEditVocabulary = useCanEditBlogVocabulary();
    const navigate = useNavigate();
    const { user } = useSession();
    const [text, setText] = useState(initialData?.blurbText ?? initialData?.excerpt ?? '');
    const [crossposts, setCrossposts] = useState<PostCrosspost[]>(initialData?.crossposts ?? []);
    const [status, setStatus] = useState<PostStatus>(initialData?.status ?? 'draft');
    const [allowComments, setAllowComments] = useState(initialData?.allowComments ?? true);
    const [publishAt, setPublishAt] = useState(toLocalInput(initialData?.publishAt));
    const [detailsOpen, setDetailsOpen] = useDetailsPanel();
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const [alert, setAlert] = useState<{ open: boolean; title: string; message: string }>({
        open: false,
        title: '',
        message: '',
    });
    const [pendingSavedPostId, setPendingSavedPostId] = useState<string | null>(null);
    const tags = usePostTags(initialData?.id);

    const createBlurb = useApiMutation<BlurbEditorPost, BlurbPayload>({
        endpoint: '/api/blog/blurbs',
        method: 'POST',
        invalidateEntities: ['posts'],
    });
    const updateBlurb = useApiMutation<BlurbEditorPost, BlurbPayload & { id: string }>({
        endpoint: (variables) => `/api/blog/blurbs/${encodeURIComponent(variables.id)}`,
        method: 'PATCH',
        invalidateEntities: ['posts'],
    });
    const deletePost = blogPostHooks.useDelete();

    // Compared with what was last saved, not with the stored thought: writing goes on while a save is under way
    const keyOf = (forStatus: PostStatus) =>
        JSON.stringify([text, crosspostsKey(crossposts), forStatus, allowComments, publishAt]);
    const [savedKey, setSavedKey] = useState(() => keyOf(status));
    const isDirty = keyOf(status) !== savedKey || tags.dirty;
    const { blocker, allowNavigateRef } = useEditorLeaveGuard(isDirty || saveFailed);

    const previewText = text.trim();
    const tooLong = text.length > BLURB_MAX_LENGTH;

    const handleSave = async (publishNow: boolean) => {
        if (!previewText || previewText.length > BLURB_MAX_LENGTH) {
            setAlert({
                open: true,
                title: previewText ? 'A little too long' : 'Nothing written yet',
                message: `A thought is between 1 and ${BLURB_MAX_LENGTH.toLocaleString()} characters. Longer than that is an article.`,
            });
            return;
        }

        const resolvedStatus = publishNow ? 'published' : status;
        const publishAtValue = fromLocalInput(publishAt);
        if (resolvedStatus === 'scheduled' && !publishAtValue) {
            setDetailsOpen(true);
            setAlert({ open: true, title: 'Pick a time', message: 'A scheduled thought needs a date and a time.' });
            return;
        }

        const payload: BlurbPayload = {
            text: previewText,
            // An empty list clears the links; the server rejects anything that is not a real URL.
            crossposts: cleanCrossposts(crossposts),
            status: resolvedStatus,
            allowComments,
            publishAt: resolvedStatus === 'scheduled' ? publishAtValue : null,
        };

        setSaving(true);
        try {
            const saved = initialData
                ? await updateBlurb.mutateAsync({ id: initialData.id, ...payload })
                : await createBlurb.mutateAsync(payload);
            setStatus(resolvedStatus);
            setSavedKey(keyOf(resolvedStatus));
            setSaveFailed(false);
            // The thought is written by now and must not be written twice, so a tag that fails is reported on its
            // own instead of failing the save. See AdminPhotoJournalEditor for the full reasoning.
            const tagFailures = await tags.sync(saved.id);
            if (tagFailures > 0) {
                if (!initialData) setPendingSavedPostId(saved.id);
                setAlert({
                    open: true,
                    title: 'Saved, but the tags did not all stick',
                    message: tagsMissedMessage('thought', tagFailures),
                });
                return;
            }
            // Publishing is the end of a thought; saving is a pause in one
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
                title: 'The thought was not deleted',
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
    const canSave = !saving && (isDirty || saveFailed) && !tooLong;
    const live = initialData?.status === 'published';
    useSaveShortcut(() => void handleSave(false), canSave);

    return (
        <>
            <EditorFrame
                heading={initialData ? 'Edit thought' : 'New thought'}
                status={<PostStatusChip status={status} />}
                save={{ status: saveStatus, at: initialData?.updatedAt }}
                detailsOpen={detailsOpen}
                onDetailsOpenChange={setDetailsOpen}
                tools={
                    initialData && live ? (
                        <Button variant="ghost" size="icon-sm" asChild>
                            <a
                                href={getPublicContentPath(initialData.slug, 'blurb')}
                                target="_blank"
                                rel="noreferrer"
                                aria-label="View thought"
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
                        canPublishNow={!saving && Boolean(previewText) && !tooLong}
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
                            <CrosspostsField value={crossposts} onChange={setCrossposts} noun="thought" />
                        </DetailRow>
                        {initialData && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="-ml-3 mt-4 text-destructive-text hover:text-destructive-text"
                                onClick={() => setDeleteOpen(true)}
                            >
                                <Trash2 className="draw-line" />
                                Delete thought
                            </Button>
                        )}
                    </>
                }
            >
                <textarea
                    autoFocus
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    aria-label="Your thought"
                    aria-invalid={tooLong || undefined}
                    placeholder="The tram was full, so we walked."
                    rows={4}
                    className="block min-h-40 w-full resize-none border-0 bg-transparent p-0 font-heading text-2xl font-medium leading-[1.4] tracking-[-0.025em] text-foreground outline-hidden [field-sizing:content] placeholder:text-faint-foreground focus:outline-hidden"
                />
                <div className="mt-6">
                    <LengthLine length={text.length} max={BLURB_MAX_LENGTH} />
                </div>
                {tooLong && (
                    <p role="alert" className="mt-2 text-sm text-warning-text">
                        {(text.length - BLURB_MAX_LENGTH).toLocaleString()} characters over. Trim it, or write it as an
                        article.
                    </p>
                )}

                {previewText && !tooLong && (
                    <section aria-labelledby="thought-preview" className="mt-12 border-t pt-6">
                        <h2
                            id="thought-preview"
                            className="mb-6 font-heading text-base font-semibold tracking-[-0.02em] text-muted-foreground"
                        >
                            In the timeline
                        </h2>
                        <BrandScope name="blog">
                            <BlurbRenderer
                                variant="timeline"
                                disableHooks
                                post={{
                                    id: initialData?.id ?? 'preview',
                                    title: createBlurbTitle(previewText),
                                    slug: initialData?.slug ?? 'preview',
                                    blurbText: previewText,
                                    crossposts: cleanCrossposts(crossposts),
                                    excerpt: previewText,
                                    contentType: 'blurb',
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
                        </BrandScope>
                    </section>
                )}
            </EditorFrame>

            <ConfirmDialog
                open={deleteOpen}
                title="Delete this thought?"
                description="It leaves the timeline and its address stops working. This cannot be undone."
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
