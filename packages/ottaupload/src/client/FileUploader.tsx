import React, { useRef, useState } from 'react';
import type { FileUploaderProps } from '../types';
import { useFileUpload } from '../hooks/useFileUpload';
import { useDragAndDrop } from '../hooks/useDragAndDrop';
import { FileUploadList } from './FileUploadList';
import { Icon, UploadButton } from './parts';
import { describeLimits, sortOut } from './words';

const ARROW = (
    <>
        <path d="M12 15V4" />
        <path d="m7 9 5-5 5 5" />
        <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </>
);

export function FileUploader({
    onUpload,
    onUploadComplete,
    onUploadError,
    onUploadProgress,
    variant = 'dropzone',
    maxFiles = 1,
    maxFileSize,
    acceptedFileTypes,
    uploadEndpoint,
    autoUpload = false,
    purpose,
    disabled = false,
    className = '',
}: FileUploaderProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [problems, setProblems] = useState<string[]>([]);

    const { files, isUploading, addFiles, uploadAll, removeFile, clearFiles, retryUpload } = useFileUpload({
        maxFiles,
        maxFileSize,
        acceptedFileTypes,
        uploadEndpoint,
        autoUpload,
        purpose,
        onUploadComplete,
        onUploadError,
        onUploadProgress,
    });

    const many = maxFiles > 1;

    const take = (chosen: File[]) => {
        if (chosen.length === 0) return;
        if (onUpload) {
            void onUpload(chosen);
            return;
        }
        // One file at a time: choosing again means another one instead, unless the first is still on its way
        const replaces = !many && files.length > 0 && !isUploading;
        const { fits, problems: found } = sortOut(
            chosen,
            { maxFiles, maxFileSize, acceptedFileTypes },
            replaces ? 0 : files.length,
        );
        setProblems(found);
        for (const problem of found) onUploadError?.(new Error(problem));
        if (fits.length === 0) return;
        if (replaces) clearFiles();
        addFiles(fits);
    };

    const { isDragging, handleDragEnter, handleDragLeave, handleDragOver, handleDrop } = useDragAndDrop({
        onDrop: take,
        // Files of the wrong kind are let through to be named; a host with its own handler still gets only the right ones
        accept: onUpload ? acceptedFileTypes : undefined,
        multiple: many,
        disabled,
    });

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        take(Array.from(e.target.files || []));
        // The same file can be chosen again
        e.target.value = '';
    };

    const browse = () => fileInputRef.current?.click();

    const waiting = files.filter((file) => file.status === 'pending').length;
    const done = files.filter((file) => file.status === 'success').length;
    const limits = describeLimits({ maxFiles, maxFileSize, acceptedFileTypes });

    return (
        <div data-slot="file-uploader" className={className}>
            <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileSelect}
                multiple={many}
                accept={acceptedFileTypes?.join(',')}
                disabled={disabled}
                className="hidden"
                aria-label="File input"
            />

            {variant === 'button' ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <UploadButton onClick={browse} disabled={disabled}>
                        <Icon>{ARROW}</Icon>
                        {many ? 'Choose files' : 'Choose a file'}
                    </UploadButton>
                    <span className="text-sm text-muted-foreground">{limits}</span>
                </div>
            ) : (
                <button
                    type="button"
                    data-slot="drop-zone"
                    data-dragging={isDragging || undefined}
                    disabled={disabled}
                    onClick={browse}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                    className={`group/drop flex min-h-44 w-full flex-col items-center justify-center rounded-xl border-[1.5px] border-dashed px-6 py-8 text-center transition duration-normal ease-theme disabled:cursor-not-allowed disabled:opacity-50 ${
                        isDragging ? 'border-primary bg-accent' : 'border-input bg-card enabled:hover:border-foreground'
                    }`}
                >
                    {/* One wrapper that takes no pointer events: a file crossing the words does not leave the zone */}
                    <span className="pointer-events-none flex flex-col items-center">
                        <span
                            className={`mb-3 transition duration-normal ease-theme group-enabled/drop:group-hover/drop:-translate-y-1 ${
                                isDragging ? '-translate-y-1 text-primary' : 'text-foreground'
                            }`}
                        >
                            <Icon className="size-7 [stroke-width:1.5]">{ARROW}</Icon>
                        </span>
                        <span className="text-sm font-semibold text-foreground">
                            {isDragging
                                ? 'Let go to add'
                                : many
                                  ? 'Drop files here, or choose them'
                                  : 'Drop a file here, or choose one'}
                        </span>
                        <span className="mt-1 text-[0.8125rem] text-muted-foreground">{limits}</span>
                    </span>
                </button>
            )}

            {problems.length > 0 && (
                <div role="alert" className="mt-3 flex flex-col gap-1 text-sm text-destructive-text">
                    {problems.map((problem) => (
                        <p key={problem} className="break-words">
                            {problem}
                        </p>
                    ))}
                </div>
            )}

            {files.length > 0 && (
                <div className="mt-4 flex flex-col gap-4">
                    <FileUploadList
                        files={files}
                        onRemove={(id) => {
                            setProblems([]);
                            removeFile(id);
                        }}
                        onRetry={(id) => void retryUpload(id)?.catch(() => undefined)}
                    />
                    <p role="status" className="sr-only">
                        {`${done} of ${files.length} uploaded`}
                    </p>
                    {!autoUpload && waiting > 0 && (
                        <UploadButton
                            variant="default"
                            className="self-start"
                            disabled={isUploading}
                            onClick={() => void uploadAll()}
                        >
                            {waiting === 1 ? 'Upload the file' : `Upload ${waiting} files`}
                        </UploadButton>
                    )}
                </div>
            )}
        </div>
    );
}
