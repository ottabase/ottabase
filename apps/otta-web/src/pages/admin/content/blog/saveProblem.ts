import { isApiError } from '@/lib/api';

/**
 * What a dialog should say about a save that failed, or null when it needs none: any other failure is already said by
 * the shared error toast, and the bar keeps showing "Not saved". A dialog would only stop the writing.
 */
export function saveProblem(error: unknown): { title: string; message: string } | null {
    if (!isApiError(error)) return null;
    if (error.status === 409) {
        return {
            title: 'Someone else saved this post',
            message: 'It changed while you were writing. Copy your changes, reload the page and add them again.',
        };
    }
    // Trying again does not fix a refusal or a field the server will not take: its reason is what helps
    if ((error.status === 403 || error.status === 422) && error.message) {
        return { title: 'Not saved', message: error.message };
    }
    return null;
}
