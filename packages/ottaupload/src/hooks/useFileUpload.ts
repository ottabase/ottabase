import { useCallback, useEffect, useRef, useState } from 'react';
import type { UploadFile, UploadConfig, UploadResponse } from '../types';
import { validateFiles } from '../validation';

export interface UseFileUploadOptions extends UploadConfig {
    onUploadComplete?: (files: UploadFile[]) => void;
    onUploadError?: (error: Error) => void;
    onUploadProgress?: (progress: number, file: UploadFile) => void;
}

export function useFileUpload(options: UseFileUploadOptions = {}) {
    const [files, setState] = useState<UploadFile[]>([]);
    // The list as it is now, not as it was at the last render: a caller may clear it and add to it in one go
    const latest = useRef(files);
    const setFiles = useCallback((change: (files: UploadFile[]) => UploadFile[]) => {
        latest.current = change(latest.current);
        setState(latest.current);
    }, []);
    const [isUploading, setIsUploading] = useState(false);
    /** The requests under way, by file: removing a file, or leaving the page, stops its upload. */
    const requests = useRef(new Map<string, XMLHttpRequest>());
    useEffect(() => {
        const running = requests.current;
        return () => running.forEach((request) => request.abort());
    }, []);

    const {
        maxFiles = 1,
        maxFileSize,
        acceptedFileTypes,
        uploadEndpoint = '/api/files',
        purpose = 'media',
        autoUpload = false,
        onUploadComplete,
        onUploadError,
        onUploadProgress,
    } = options;

    /**
     * Add files to upload queue
     */
    const addFiles = useCallback(
        (newFiles: File[]) => {
            // Validate files
            const validation = validateFiles(newFiles, {
                maxFiles: Math.max(0, maxFiles - latest.current.length),
                maxFileSize,
                acceptedFileTypes,
            });

            if (!validation.valid) {
                const error = new Error(validation.errors.join(', '));
                onUploadError?.(error);
                return;
            }

            // Create upload file objects
            const uploadFiles: UploadFile[] = newFiles.map((file) => ({
                id: crypto.randomUUID(),
                file,
                status: 'pending',
                progress: 0,
            }));

            setFiles((prev) => [...prev, ...uploadFiles]);

            // Auto-upload if enabled
            if (autoUpload) {
                void uploadBatch(uploadFiles);
            }
        },
        [maxFiles, maxFileSize, acceptedFileTypes, autoUpload, onUploadError, onUploadComplete],
    );

    /**
     * Upload a single file
     */
    const uploadSingleFile = async (uploadFile: UploadFile): Promise<UploadFile> => {
        try {
            // Update status
            setFiles((prev) =>
                prev.map((f) => (f.id === uploadFile.id ? { ...f, status: 'uploading', progress: 0 } : f)),
            );

            // Create form data
            const formData = new FormData();
            formData.append('file', uploadFile.file);
            formData.append('purpose', purpose);

            // Upload with progress tracking
            const xhr = new XMLHttpRequest();
            requests.current.set(uploadFile.id, xhr);

            // Progress handler
            xhr.upload.addEventListener('progress', (e) => {
                if (e.lengthComputable) {
                    const progress = Math.round((e.loaded / e.total) * 100);
                    setFiles((prev) => prev.map((f) => (f.id === uploadFile.id ? { ...f, progress } : f)));
                    onUploadProgress?.(progress, uploadFile);
                }
            });

            // Response handler
            return new Promise<UploadFile>((resolve, reject) => {
                xhr.addEventListener('load', () => {
                    // Wrap in try/catch: throwing inside an XHR async callback won't be caught
                    // by the Promise — we must call reject() explicitly.
                    try {
                        if (xhr.status >= 200 && xhr.status < 300) {
                            const response = JSON.parse(xhr.responseText) as UploadResponse;

                            if (response.success && response.file) {
                                const uploaded: UploadFile = {
                                    ...uploadFile,
                                    status: 'success',
                                    progress: 100,
                                    url: response.file.url,
                                    uploaded: response.file,
                                };
                                setFiles((prev) => prev.map((f) => (f.id === uploadFile.id ? uploaded : f)));
                                resolve(uploaded);
                            } else {
                                throw new Error(response.error || 'Upload failed');
                            }
                        } else {
                            // Parse server error message when available (e.g., 401 JSON body)
                            let message = `Upload failed with status ${xhr.status}`;
                            try {
                                const errBody = JSON.parse(xhr.responseText) as { error?: string; message?: string };
                                if (errBody.error || errBody.message) {
                                    message = errBody.error || errBody.message || message;
                                }
                            } catch {
                                // response was not JSON — keep default message
                            }
                            throw new Error(message);
                        }
                    } catch (err) {
                        const error = err instanceof Error ? err : new Error('Upload failed');
                        setFiles((prev) =>
                            prev.map((f) =>
                                f.id === uploadFile.id ? { ...f, status: 'error', error: error.message } : f,
                            ),
                        );
                        onUploadError?.(error);
                        reject(error);
                    }
                });

                xhr.addEventListener('error', () => {
                    const error = new Error('Network error during upload');
                    setFiles((prev) =>
                        prev.map((f) => (f.id === uploadFile.id ? { ...f, status: 'error', error: error.message } : f)),
                    );
                    onUploadError?.(error);
                    reject(error);
                });

                // Stopped on purpose: no longer in the list, and nothing to report
                xhr.addEventListener('abort', () => reject(new DOMException('Upload stopped', 'AbortError')));
                xhr.addEventListener('loadend', () => requests.current.delete(uploadFile.id));

                xhr.open('POST', uploadEndpoint);
                xhr.send(formData);
            });
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Upload failed';
            setFiles((prev) =>
                prev.map((f) => (f.id === uploadFile.id ? { ...f, status: 'error', error: errorMessage } : f)),
            );
            onUploadError?.(error instanceof Error ? error : new Error(errorMessage));
            throw error;
        }
    };

    /**
     * Upload a batch and report the ones that succeeded.
     *
     * Completion is built from the upload RESULTS, not from `files` state: that state is a
     * render-time snapshot and does not yet hold the success updates (nor, for autoUpload,
     * the files themselves). Each failure was already reported via onUploadError.
     */
    const uploadBatch = async (batch: UploadFile[]) => {
        setIsUploading(true);
        try {
            const settled = await Promise.allSettled(batch.map((file) => uploadSingleFile(file)));
            const uploaded = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
            if (uploaded.length > 0) onUploadComplete?.(uploaded);
        } finally {
            setIsUploading(false);
        }
    };

    /**
     * Upload all pending files
     */
    const uploadAll = useCallback(async () => {
        const pendingFiles = files.filter((f) => f.status === 'pending');
        if (pendingFiles.length === 0) return;
        await uploadBatch(pendingFiles);
    }, [files, onUploadComplete, onUploadError]);

    /**
     * Remove a file from the upload queue
     */
    const removeFile = useCallback((fileId: string) => {
        requests.current.get(fileId)?.abort();
        setFiles((prev) => prev.filter((f) => f.id !== fileId));
    }, []);

    /**
     * Clear all files
     */
    const clearFiles = useCallback(() => {
        requests.current.forEach((request) => request.abort());
        setFiles(() => []);
    }, []);

    /**
     * Retry failed upload
     */
    const retryUpload = useCallback(
        async (fileId: string) => {
            const file = files.find((f) => f.id === fileId);
            // Through the batch, so a file that arrives the second time is reported like any other
            if (file && file.status === 'error') await uploadBatch([file]);
        },
        [files, onUploadComplete, onUploadError],
    );

    return {
        files,
        isUploading,
        addFiles,
        uploadAll,
        removeFile,
        clearFiles,
        retryUpload,
    };
}
