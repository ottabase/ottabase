import React, { useEffect, useState } from 'react';
import type { UploadFile } from '../types';
import { formatFileSize } from '../validation';
import { Icon, UploadButton } from './parts';
import { explainFailure } from './words';

export interface FileUploadItemProps {
    file: UploadFile;
    onRemove?: (id: string) => void;
    onRetry?: (id: string) => void;
    showRemove?: boolean;
}

/** An image shows itself; any other file is a small sheet with its extension on it. */
function Thumbnail({ file }: { file: File }) {
    const [address, setAddress] = useState<string | null>(null);

    useEffect(() => {
        if (!file.type.startsWith('image/')) return;
        const next = URL.createObjectURL(file);
        setAddress(next);
        return () => URL.revokeObjectURL(next);
    }, [file]);

    const extension = file.name.includes('.') ? file.name.split('.').pop() : '';
    return (
        <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md bg-secondary text-[0.625rem] font-semibold uppercase text-subtle-foreground">
            {address ? (
                <img src={address} alt="" className="size-full object-cover" onError={() => setAddress(null)} />
            ) : (
                (extension || 'file').slice(0, 4)
            )}
        </span>
    );
}

export function FileUploadItem({ file, onRemove, onRetry, showRemove = true }: FileUploadItemProps) {
    const { status } = file;
    const sending = status === 'uploading';
    // All of it has left the browser; the server is still checking and storing it
    const finishing = sending && file.progress >= 100;

    return (
        <li data-slot="file-row" data-status={status} className="relative flex min-h-16 items-center gap-3 py-3">
            <Thumbnail file={file.file} />

            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground" title={file.file.name}>
                    {file.file.name}
                </p>
                {status === 'error' ? (
                    <p role="alert" className="text-[0.8125rem] text-destructive-text">
                        {explainFailure(file.error)}
                    </p>
                ) : (
                    <p className="text-[0.8125rem] tabular-nums text-muted-foreground">
                        {formatFileSize(file.file.size)}
                        {status === 'success' && ', uploaded'}
                        {finishing && ', being stored'}
                    </p>
                )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
                {sending && (
                    <span className="min-w-10 text-right text-[0.8125rem] font-medium tabular-nums text-foreground">
                        {file.progress}%
                    </span>
                )}
                {status === 'success' && (
                    <span className="draw-in grid size-8 place-items-center text-success">
                        <Icon className="size-5">
                            <path d="m5 13 4 4L19 7" />
                        </Icon>
                    </span>
                )}
                {status === 'error' && onRetry && (
                    <UploadButton className="h-8 px-3" onClick={() => onRetry(file.id)}>
                        Try again
                    </UploadButton>
                )}
                {/* Not while it is on its way: taking the row off would not stop the file from arriving */}
                {showRemove && onRemove && !sending && (
                    <UploadButton
                        variant="ghost"
                        className="size-8"
                        onClick={() => onRemove(file.id)}
                        aria-label={`Remove ${file.file.name} from the list`}
                        title="Remove from the list"
                    >
                        <Icon>
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                        </Icon>
                    </UploadButton>
                )}
            </div>

            {/* The row's own rule fills as the file goes, and leaves once it has arrived */}
            <span
                role={sending ? 'progressbar' : undefined}
                aria-label={sending ? `Uploading ${file.file.name}` : undefined}
                aria-valuemin={sending ? 0 : undefined}
                aria-valuemax={sending ? 100 : undefined}
                aria-valuenow={sending ? file.progress : undefined}
                className={`absolute inset-x-0 -bottom-px h-0.5 origin-left rounded-full bg-primary transition duration-slow ease-theme ${
                    sending || status === 'success' ? '' : 'opacity-0'
                } ${status === 'success' ? 'opacity-0 delay-300' : ''}`}
                style={{ transform: `scaleX(${sending || status === 'success' ? file.progress / 100 : 0})` }}
            />
        </li>
    );
}
