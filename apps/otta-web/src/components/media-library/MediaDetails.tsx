/** One file: how it looks, the words that travel with it, where it is, and what can be done to it. */
import { reasonOf } from '@/components/editor/reasonOf';
import { RelativeTime } from '@/components/RelativeTime';
import { api } from '@/lib/api';
import { formatMediaFileSize, getMediaDisplayTitle, type MediaLibraryItemLike } from '@ottabase/medialibrary';
import { MediaPreview } from '@ottabase/medialibrary/react';
import {
    Button,
    CopyButton,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Input,
    Textarea,
} from '@ottabase/ui';
import { Expand, ExternalLink, LockOpen, ShieldOff, Trash2, X } from 'lucide-react';
import { useState } from 'react';

/** The words of a file, kept while someone looks at another one and comes back. */
export interface MediaWords {
    title: string;
    altText: string;
    caption: string;
}

export const wordsOf = (item: MediaLibraryItemLike): MediaWords => ({
    title: item.title || '',
    altText: item.altText || '',
    caption: item.caption || '',
});

const AUDIENCES: Record<MediaLibraryItemLike['audience'], string> = {
    public: 'Anyone',
    members: 'Members',
    owner: 'Only you',
};

export interface MediaDetailsProps {
    item: MediaLibraryItemLike;
    words: MediaWords;
    onWordsChange: (words: MediaWords) => void;
    /** Reads the list again, so the stored words come back. */
    onSaved: () => Promise<void>;
    onOpen: () => void;
    onClose?: () => void;
    canModerate: boolean;
    moderating: boolean;
    onQuarantine: () => void;
    onRestore: () => void;
    onDelete?: () => void;
}

export function MediaDetails({
    item,
    words,
    onWordsChange,
    onSaved,
    onOpen,
    onClose,
    canModerate,
    moderating,
    onQuarantine,
    onRestore,
    onDelete,
}: MediaDetailsProps) {
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const stored = wordsOf(item);
    const changed = (Object.keys(stored) as (keyof MediaWords)[]).some((key) => stored[key] !== words[key]);
    const playable = item.mediaKind === 'video' || item.mediaKind === 'audio';
    const viewable = item.mediaKind === 'image' || playable;

    const save = async () => {
        setSaving(true);
        setProblem(null);
        try {
            // Media rows change only through the files service; generic CRUD reads them.
            await api(`/api/files/${encodeURIComponent(item.id)}`, {
                method: 'PATCH',
                body: {
                    title: words.title || null,
                    altText: words.altText || null,
                    caption: words.caption || null,
                },
            });
            await onSaved();
        } catch (error) {
            setProblem(reasonOf(error));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="relative overflow-hidden rounded-lg bg-muted">
                <div
                    className="max-h-72 w-full"
                    style={{
                        aspectRatio:
                            item.width && item.height
                                ? item.width / item.height
                                : item.mediaKind === 'video'
                                  ? 16 / 9
                                  : 4 / 3,
                    }}
                >
                    <MediaPreview item={item} mode="detail" fit="contain" className="!rounded-none" sizes="320px" />
                </div>
                {item.mediaKind === 'image' && (
                    <button
                        type="button"
                        onClick={onOpen}
                        aria-label="Open full screen"
                        className="group/open absolute inset-0 cursor-zoom-in"
                    >
                        <span className="absolute right-2 top-2 grid size-8 place-items-center rounded-md bg-popover text-popover-foreground opacity-0 shadow-sm transition-opacity duration-normal ease-theme group-hover/open:opacity-100 group-focus-visible/open:opacity-100 [@media(hover:none)]:opacity-100">
                            <Expand className="size-4" />
                        </span>
                    </button>
                )}
            </div>

            <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 break-words font-heading text-base font-semibold leading-snug tracking-[-0.02em]">
                        {getMediaDisplayTitle(item)}
                    </h2>
                    <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
                        Added <RelativeTime value={item.createdAt ?? null} fallback="some time ago" />
                    </p>
                </div>
                {onClose && (
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Close the details"
                        className="-mr-1.5 -mt-1"
                        onClick={onClose}
                    >
                        <X />
                    </Button>
                )}
            </div>

            <div className="flex flex-wrap gap-2">
                <CopyButton
                    value={new URL(item.url, window.location.origin).href}
                    label="address"
                    notify
                    variant="outline"
                    size="sm"
                >
                    Copy address
                </CopyButton>
                <Button variant="outline" size="sm" asChild>
                    <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open the file in a new tab"
                    >
                        <ExternalLink className="draw-line" />
                        Open
                    </a>
                </Button>
                {viewable && item.mediaKind !== 'image' && (
                    <Button variant="outline" size="icon-sm" aria-label="Open full screen" onClick={onOpen}>
                        <Expand className="draw-line" />
                    </Button>
                )}
            </div>

            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    if (changed) void save();
                }}
            >
                <FieldGroup>
                    <Field>
                        <FieldLabel htmlFor="media-title">Title</FieldLabel>
                        <Input
                            id="media-title"
                            value={words.title}
                            onChange={(event) => onWordsChange({ ...words, title: event.target.value })}
                            placeholder={item.originalName}
                        />
                    </Field>
                    {item.mediaKind === 'image' && (
                        <Field>
                            <FieldLabel htmlFor="media-alt">Alt text</FieldLabel>
                            <Textarea
                                id="media-alt"
                                value={words.altText}
                                onChange={(event) => onWordsChange({ ...words, altText: event.target.value })}
                                placeholder="Three paper hills under a pale sun"
                                rows={2}
                            />
                            <FieldDescription>What someone who cannot see it should know.</FieldDescription>
                        </Field>
                    )}
                    <Field>
                        <FieldLabel htmlFor="media-caption">Caption</FieldLabel>
                        <Textarea
                            id="media-caption"
                            value={words.caption}
                            onChange={(event) => onWordsChange({ ...words, caption: event.target.value })}
                            placeholder="Shown under it in a post"
                            rows={2}
                        />
                    </Field>
                </FieldGroup>
                {changed && problem && (
                    <p role="alert" className="mt-4 text-sm text-destructive-text">
                        {problem}
                    </p>
                )}
                {(changed || saving) && (
                    <div className="mt-4 flex justify-end gap-2">
                        <Button type="button" variant="ghost" disabled={saving} onClick={() => onWordsChange(stored)}>
                            Discard
                        </Button>
                        <Button type="submit" loading={saving}>
                            Save changes
                        </Button>
                    </div>
                )}
            </form>

            <DataList className="border-t pt-5">
                <DataListItem>
                    <DataListLabel>File</DataListLabel>
                    <DataListValue className="break-all">{item.originalName}</DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Size</DataListLabel>
                    <DataListValue className="tabular-nums">
                        {formatMediaFileSize(item.fileSize)}
                        {item.width && item.height ? `, ${item.width} by ${item.height}` : ''}
                    </DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Type</DataListLabel>
                    <DataListValue className="font-mono text-[0.8125rem]">{item.mimeType}</DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Seen by</DataListLabel>
                    <DataListValue>{AUDIENCES[item.audience] ?? item.audience}</DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Stored at</DataListLabel>
                    <DataListValue className="break-all font-mono text-xs leading-relaxed">
                        {item.storageKey}
                    </DataListValue>
                </DataListItem>
            </DataList>

            {(canModerate || onDelete) && (
                <div className="flex flex-wrap items-center gap-1 border-t pt-4">
                    {canModerate &&
                        (item.status === 'quarantined' ? (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="-ml-3"
                                loading={moderating}
                                onClick={onRestore}
                            >
                                <LockOpen className="draw-line" />
                                Restore
                            </Button>
                        ) : (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="-ml-3"
                                disabled={moderating}
                                onClick={onQuarantine}
                            >
                                <ShieldOff className="draw-line" />
                                Quarantine
                            </Button>
                        ))}
                    {onDelete && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive-text hover:text-destructive-text"
                            onClick={onDelete}
                        >
                            <Trash2 className="draw-line" />
                            Delete
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}
