/**
 * Which post statuses a status select offers. Pure, with no session or config, so a component that
 * receives "may this person publish?" as a prop can use it without loading either.
 */

/** True for a status that puts a post live, which only someone who may publish can choose. */
export function isLivePostStatus(status: string | null | undefined): boolean {
    return status === 'published' || status === 'scheduled';
}

/**
 * Whether a status select should offer `value` to this person. Someone who may not publish is not
 * offered a live status, except the one the item already has, so the select still shows it.
 */
export function offersPostStatus(value: string, canPublish: boolean, currentStatus?: string | null): boolean {
    return canPublish || !isLivePostStatus(value) || value === currentStatus;
}
