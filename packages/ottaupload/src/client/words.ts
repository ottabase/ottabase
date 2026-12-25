import { formatFileSize, validateFileSize, validateFileType } from '../validation';

/** "images, PDF and CSV": MIME types as a person says them. */
export function describeTypes(types: string[]): string {
    const names = types.map((type) => {
        const [group, kind = ''] = type.split('/');
        if (kind === '*') return group === 'image' || group === 'video' ? `${group}s` : group;
        if (type === 'text/plain') return 'text';
        // application/vnd.ms-excel and the like have no name worth showing: their last word is the closest
        return (kind.split(/[.+-]/).filter(Boolean).pop() ?? kind).toUpperCase();
    });
    return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export interface UploadLimits {
    maxFiles: number;
    maxFileSize?: number;
    acceptedFileTypes?: string[];
}

/** What fits, in one line under the drop zone. */
export function describeLimits({ maxFiles, maxFileSize, acceptedFileTypes }: UploadLimits): string {
    const what = acceptedFileTypes?.length ? describeTypes(acceptedFileTypes) : maxFiles > 1 ? 'any files' : 'any file';
    const size = maxFileSize ? `up to ${formatFileSize(maxFileSize)}${maxFiles > 1 ? ' each' : ''}` : '';
    const count = maxFiles > 1 ? `${maxFiles} at most` : '';
    const line = [what, size, count].filter(Boolean).join(', ');
    return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The files that can be taken, and what to say about the rest. */
export function sortOut(
    files: File[],
    { maxFiles, maxFileSize, acceptedFileTypes }: UploadLimits,
    taken: number,
): { fits: File[]; problems: string[] } {
    const problems: string[] = [];
    const fits = files.filter((file) => {
        if (!validateFileType(file, acceptedFileTypes)) {
            problems.push(
                `${file.name} is not one of the kinds taken here: ${describeTypes(acceptedFileTypes ?? [])}.`,
            );
            return false;
        }
        if (!validateFileSize(file, maxFileSize)) {
            problems.push(
                `${file.name} is ${formatFileSize(file.size)}. Choose one under ${formatFileSize(maxFileSize ?? 0)}.`,
            );
            return false;
        }
        return true;
    });
    const room = Math.max(0, maxFiles - taken);
    if (fits.length > room) {
        problems.push(
            room === 0
                ? `That is all ${maxFiles}. Remove one to add another.`
                : `There was room for ${room} more, so ${fits.length - room} ${fits.length - room === 1 ? 'was' : 'were'} left out.`,
        );
    }
    return { fits: fits.slice(0, room), problems };
}

/** What went wrong and what to do about it. The server's own words are kept when it gave some. */
export function explainFailure(message = ''): string {
    if (/network error/i.test(message)) return 'The connection dropped. Check it and try again.';
    if (/status 401|^unauthori[sz]ed$/i.test(message)) return 'Sign in to upload files.';
    if (/status 413/.test(message)) return 'The file is too large for the server.';
    if (/status 429/.test(message)) return 'Too many uploads at once. Wait a minute, then try again.';
    if (!message || /upload failed/i.test(message)) return 'The server could not take it. Try again in a moment.';
    return message;
}
