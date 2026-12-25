/**
 * Uploads that do not stop the work around them: each file is a tile in the grid from the moment it is chosen, one is
 * sent at a time, and one that fails stays where it is with the reason and a way to try again.
 */
import { api } from '@/lib/api';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface MediaUpload {
    key: string;
    file: File;
    /** `landed` is stored, and holds its place until the list has been read again. */
    state: 'waiting' | 'sending' | 'landed' | 'failed';
    /** A picture of what is on its way, for images. */
    preview: string | null;
    error?: string;
    /** The stored file, once landed. */
    id?: string;
}

interface UploadAnswer {
    file?: { id?: string };
}

let serial = 0;

export function useMediaUploads(onUploaded: (ids: string[]) => Promise<void> | void) {
    const [uploads, setUploads] = useState<MediaUpload[]>([]);
    const uploadsRef = useRef(uploads);
    uploadsRef.current = uploads;
    const busy = useRef(false);
    const done = useRef(onUploaded);
    done.current = onUploaded;

    const drop = useCallback((keys: string[]) => {
        setUploads((list) => {
            for (const item of list) if (keys.includes(item.key) && item.preview) URL.revokeObjectURL(item.preview);
            return list.filter((item) => !keys.includes(item.key));
        });
    }, []);

    // One step at a time: send the next file, or, with none left to send, swap what landed for its real tiles
    useEffect(() => {
        if (busy.current) return;
        const patch = (key: string, changes: Partial<MediaUpload>) =>
            setUploads((list) => list.map((item) => (item.key === key ? { ...item, ...changes } : item)));

        const next = uploads.find((item) => item.state === 'waiting');
        if (next) {
            busy.current = true;
            patch(next.key, { state: 'sending', error: undefined });
            const body = new FormData();
            body.append('file', next.file);
            body.append('purpose', 'media');
            void api<UploadAnswer>('/api/files', { method: 'POST', body })
                .then(
                    (answer) => ({ state: 'landed' as const, id: answer?.file?.id }),
                    (error: unknown) => ({
                        state: 'failed' as const,
                        error: error instanceof Error && error.message ? error.message : 'It did not arrive.',
                    }),
                )
                .then((outcome) => {
                    busy.current = false;
                    patch(next.key, outcome);
                });
            return;
        }

        const landed = uploads.filter((item) => item.state === 'landed');
        if (landed.length === 0) return;
        busy.current = true;
        void (async () => {
            try {
                // Read before the placeholders go, so nothing blinks
                await done.current(landed.flatMap((item) => item.id ?? []));
            } finally {
                busy.current = false;
                drop(landed.map((item) => item.key));
            }
        })();
    }, [uploads, drop]);

    useEffect(
        () => () => {
            for (const item of uploadsRef.current) if (item.preview) URL.revokeObjectURL(item.preview);
        },
        [],
    );

    return {
        uploads,
        add: useCallback((files: Iterable<File>) => {
            const items = [...files].map<MediaUpload>((file) => ({
                key: `upload-${++serial}`,
                file,
                state: 'waiting',
                preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
            }));
            if (items.length > 0) setUploads((list) => [...list, ...items]);
        }, []),
        retry: useCallback(
            (key: string) =>
                setUploads((list) =>
                    list.map((item) => (item.key === key ? { ...item, state: 'waiting', error: undefined } : item)),
                ),
            [],
        ),
        dismiss: useCallback((key: string) => drop([key]), [drop]),
    };
}
