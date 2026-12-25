/**
 * A post's past: every saved version on one line, newest first, and the three things you can do with one: read it,
 * see what changed since, and bring it back.
 */
import { RelativeTime } from '@/components/RelativeTime';
import { MediaLightboxProvider } from '@ottabase/medialibrary/react';
import type { BlogPostData } from '@ottabase/ottablog';
import type { OutputData } from '@ottabase/ottaeditor';
import { OttaRenderer } from '@ottabase/ottarenderer';
import {
    BrandScope,
    Button,
    ConfirmDialog,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DiffView,
    Field,
    FieldDescription,
    FieldLabel,
    NativeSelect,
    NativeSelectOption,
    Skeleton,
} from '@ottabase/ui';
import { fileUrl } from '@ottabase/utils/media';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
// Word-level diff for the version compare (Myers, fast on long posts); DiffView renders its parts as they are
import * as Diff from 'diff';
import { BookOpen, GitCompare, RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { extractTextFromBlocks } from './postText';

export interface BlogPostVersion {
    id: string;
    postId: string;
    versionNumber: number;
    title: string;
    content: OutputData | null;
    excerpt: string | null;
    privateNotes: OutputData | null;
    footnotes: OutputData | null;
    changedBy?: string | null;
    changeNote?: string | null;
    createdAt: string;
    wordCount: number | null;
    organizationId: string | null;
    appId: string | null;
}

export interface VersionHistoryProps {
    versions: BlogPostVersion[];
    loading: boolean;
    /** False for a post that has never been saved. */
    saved: boolean;
    keep: number | null;
    onKeepChange: (keep: number | null) => void;
    /** What is on the page now, for the compare. */
    current: { title: string; content: OutputData | null | undefined };
    heroImage: BlogPostData['heroImage'];
    titleClass: string;
    onRestore: (version: BlogPostVersion) => Promise<void>;
    onDelete: (version: BlogPostVersion) => Promise<void>;
}

function wordsSince(version: BlogPostVersion, older: BlogPostVersion | undefined): string {
    if (!version.wordCount) return '';
    const words = `${version.wordCount.toLocaleString()} words`;
    if (!older?.wordCount) return words;
    const change = version.wordCount - older.wordCount;
    if (change === 0) return words;
    return `${words}, ${Math.abs(change).toLocaleString()} ${change > 0 ? 'more' : 'fewer'}`;
}

export function VersionHistory({
    versions,
    loading,
    saved,
    keep,
    onKeepChange,
    current,
    heroImage,
    titleClass,
    onRestore,
    onDelete,
}: VersionHistoryProps) {
    const [reading, setReading] = useState<BlogPostVersion | null>(null);
    const [comparing, setComparing] = useState<BlogPostVersion | null>(null);
    const [restoring, setRestoring] = useState<BlogPostVersion | null>(null);
    const [deleting, setDeleting] = useState<BlogPostVersion | null>(null);

    const diffs = useMemo(() => {
        if (!comparing) return null;
        return {
            title: Diff.diffWordsWithSpace(comparing.title || '', current.title || ''),
            // Against the last saved text, which is what the editor opened with
            text: Diff.diffWordsWithSpace(
                extractTextFromBlocks(comparing.content),
                extractTextFromBlocks(current.content),
            ),
        };
    }, [comparing, current.title, current.content]);

    const surplus = keep && versions.length > keep ? versions.length - keep : 0;

    return (
        <>
            {!saved || (!loading && versions.length === 0) ? (
                <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                    Every save after the first keeps the version before it, so you can always go back.
                </p>
            ) : loading ? (
                <div className="flex flex-col gap-2" aria-busy="true">
                    <span className="sr-only">Loading versions</span>
                    <Skeleton className="h-10" />
                    <Skeleton className="h-10" />
                </div>
            ) : (
                <ol className="relative flex max-h-80 flex-col overflow-y-auto before:absolute before:bottom-6 before:left-[5px] before:top-5 before:w-px before:bg-border">
                    {versions.map((version, index) => (
                        <li key={version.id} className="group/version relative flex flex-col gap-1 py-2.5 pl-6">
                            <span
                                aria-hidden="true"
                                className="absolute left-0 top-[1.0625rem] size-[11px] rounded-full border-2 border-input bg-card transition duration-fast ease-theme group-focus-within/version:border-primary group-hover/version:border-primary"
                            />
                            <span className="flex items-baseline justify-between gap-3 text-sm">
                                <span className="font-medium">Version {version.versionNumber}</span>
                                <RelativeTime
                                    value={version.createdAt}
                                    className="shrink-0 text-xs text-muted-foreground"
                                />
                            </span>
                            <span className="text-xs text-muted-foreground">
                                {version.changeNote || wordsSince(version, versions[index + 1])}
                            </span>
                            <span className="-ml-2 flex items-center">
                                <Button variant="ghost" size="sm" className="px-2" onClick={() => setReading(version)}>
                                    <BookOpen className="draw-line" />
                                    Read
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="px-2"
                                    onClick={() => setComparing(version)}
                                >
                                    <GitCompare className="draw-line" />
                                    Compare
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Restore version ${version.versionNumber}`}
                                    onClick={() => setRestoring(version)}
                                >
                                    <RotateCcw className="draw-line" />
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Delete version ${version.versionNumber}`}
                                    className="ml-auto text-muted-foreground hover:text-destructive-text"
                                    onClick={() => setDeleting(version)}
                                >
                                    <Trash2 className="draw-line" />
                                </Button>
                            </span>
                        </li>
                    ))}
                </ol>
            )}

            <Field>
                <FieldLabel htmlFor="maxVersionsToKeep">Keep</FieldLabel>
                <NativeSelect
                    id="maxVersionsToKeep"
                    value={keep || ''}
                    onChange={(event) => onKeepChange(event.target.value ? parseInt(event.target.value, 10) : null)}
                    wrapperClassName="w-full"
                    className="w-full"
                >
                    <NativeSelectOption value="">Every version</NativeSelectOption>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <NativeSelectOption key={n} value={n}>
                            {n === 1 ? 'The last one' : `The last ${n}`}
                        </NativeSelectOption>
                    ))}
                </NativeSelect>
                {surplus > 0 && (
                    <FieldDescription className="text-warning-text">
                        {surplus === 1 ? 'The oldest version goes' : `The ${surplus} oldest versions go`} when you save.
                    </FieldDescription>
                )}
            </Field>

            <Dialog open={reading !== null} onOpenChange={(open) => !open && setReading(null)}>
                <DialogContent className="max-h-[90dvh] max-w-4xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Version {reading?.versionNumber}</DialogTitle>
                        <DialogDescription>As a reader would have seen it.</DialogDescription>
                    </DialogHeader>
                    {reading && (
                        <BrandScope name="blog" className="mx-auto w-full max-w-[46rem] py-6">
                            <p className={titleClass}>{reading.title}</p>
                            {heroImage && (
                                <img
                                    src={sanitizeUrl(fileUrl(heroImage.image, 'full'))}
                                    alt={heroImage.alt || ''}
                                    className="mt-8 aspect-[16/9] w-full rounded-lg object-cover"
                                />
                            )}
                            {reading.excerpt && (
                                <p className="mt-8 text-lg leading-relaxed text-muted-foreground">{reading.excerpt}</p>
                            )}
                            {reading.content?.blocks?.length ? (
                                <div className="mt-8">
                                    <MediaLightboxProvider>
                                        <OttaRenderer data={reading.content} />
                                    </MediaLightboxProvider>
                                </div>
                            ) : (
                                <p className="mt-8 text-muted-foreground">This version had no text yet.</p>
                            )}
                            {reading.footnotes?.blocks?.length ? (
                                <aside className="mt-12 border-t pt-6">
                                    <h2 className="mb-3 font-heading text-base font-semibold">Footnotes</h2>
                                    <OttaRenderer
                                        className="ottarenderer--sm text-muted-foreground"
                                        data={reading.footnotes}
                                    />
                                </aside>
                            ) : null}
                        </BrandScope>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={comparing !== null} onOpenChange={(open) => !open && setComparing(null)}>
                <DialogContent className="max-h-[90dvh] max-w-4xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Since version {comparing?.versionNumber}</DialogTitle>
                        <DialogDescription>
                            The words that came in are <span className="font-medium text-success-text">green</span>, the
                            words that went are <span className="font-medium text-destructive-text">red</span>. Compared
                            with the last save.
                        </DialogDescription>
                    </DialogHeader>
                    {diffs && (
                        <div className="flex flex-col gap-6 pt-2">
                            <DiffView parts={diffs.title} className="font-heading text-2xl font-semibold" />
                            <DiffView
                                parts={diffs.text}
                                emptyMessage="The text is the same. Only pictures or settings may differ."
                                className="border-t pt-6 text-[0.9375rem] leading-relaxed"
                            />
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={restoring !== null}
                onOpenChange={(open) => !open && setRestoring(null)}
                title={`Bring back version ${restoring?.versionNumber}?`}
                description="It replaces the title, summary, text, footnotes and private notes on this page. Nothing changes for readers until you save."
                secondaryActionText="Cancel"
                primaryActionText="Bring it back"
                onConfirm={() => {
                    if (restoring) void onRestore(restoring);
                    setRestoring(null);
                }}
            />
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete version ${deleting?.versionNumber}?`}
                description="The post itself stays as it is. This version cannot be brought back."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={() => {
                    if (deleting) void onDelete(deleting);
                    setDeleting(null);
                }}
            />
        </>
    );
}
