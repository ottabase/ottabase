import { isApiError } from '@/lib/api';

/** Why a save did not go through, in the server's words when it gave any. */
export const reasonOf = (error: unknown, otherwise = 'It was not saved. Try again in a moment.'): string =>
    (isApiError(error) || error instanceof Error) && error.message ? error.message : otherwise;

/** For a mutation whose page shows `reasonOf` where it happened: the notice in the corner stays quiet. */
export const SAID_HERE = { meta: { errorPresentation: 'inline' } } as const;

/** The one notice of a page's save: "saved" takes the place of the "not saved" before it, reason and all. */
export const SAVE_NOTICE = { id: 'save', description: undefined } as const;
