import { APP_ID } from '@/ottabase/config';
import { SHORT_CODE, type ShortlinkRecord } from '@ottabase/shortlinks';

/** `shortUrl` is set by the API when the app has a redirect-only domain (SHORTLINKS_HOST). */
export type ShortlinkRow = ShortlinkRecord & { shortUrl?: string };

export interface LinkDraft {
    fullUrl: string;
    shortCode: string;
    type: string;
    /** As a datetime-local field holds it, in UTC: "2026-12-25T18:00". */
    expiryDate: string;
    interstitialEnabled: boolean;
    interstitialSeconds: number;
}

export const EMPTY_DRAFT: LinkDraft = {
    fullUrl: '',
    shortCode: '',
    type: 'redirect',
    expiryDate: '',
    interstitialEnabled: false,
    interstitialSeconds: 10,
};

export const toDraft = (link: ShortlinkRecord): LinkDraft => ({
    fullUrl: link.fullUrl,
    shortCode: link.shortCode,
    type: link.type,
    expiryDate: link.expiryDate ? new Date(link.expiryDate).toISOString().slice(0, 16) : '',
    interstitialEnabled: link.interstitialEnabled ?? false,
    interstitialSeconds: link.interstitialSeconds ?? 10,
});

export const toPayload = (draft: LinkDraft, appId?: string | null) => ({
    fullUrl: toAddress(draft.fullUrl) ?? draft.fullUrl.trim(),
    shortCode: draft.shortCode.trim(),
    type: draft.type,
    appId: (appId || APP_ID).trim(),
    expiryDate: draft.expiryDate || null,
    interstitialEnabled: draft.interstitialEnabled,
    interstitialSeconds: draft.interstitialEnabled ? draft.interstitialSeconds : null,
});

/** What was pasted, as a web address: people leave out "https://". Null when it cannot be one. */
export function toAddress(input: string): string | null {
    const text = input.trim();
    if (!text || /\s/.test(text)) return null;
    // "example.com:8080/x" is a host with a port, not a scheme; "mailto:a@b.c" is a scheme.
    const scheme = /^([a-z][a-z0-9+.-]*):(?!\d)/i.exec(text)?.[1]?.toLowerCase();
    if (scheme && scheme !== 'http' && scheme !== 'https') return null;
    try {
        const url = new URL(scheme ? text : `https://${text}`);
        const local = url.hostname === 'localhost' || /^127\.|^\[::1\]$/.test(url.hostname);
        if (local && !scheme) url.protocol = 'http:';
        return local || url.hostname.includes('.') || url.hostname.startsWith('[') ? url.toString() : null;
    } catch {
        return null;
    }
}

/** The reason a draft cannot be saved yet, by field. An empty ending is fine where one can be made up. */
export function draftErrors(draft: LinkDraft, { endingRequired }: { endingRequired: boolean }) {
    const code = draft.shortCode.trim();
    return {
        fullUrl: toAddress(draft.fullUrl) ? null : 'That is not a web address. It looks like example.com/page.',
        shortCode:
            code || endingRequired
                ? SHORT_CODE.test(code)
                    ? null
                    : 'Use 2 to 50 letters, numbers, dashes or underscores.'
                : null,
    };
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const randomCode = (): string =>
    Array.from({ length: 6 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

/** "https://www.example.com/a?b" as "example.com" and "/a?b": the part people recognise first. */
export function splitAddress(url: string): [host: string, rest: string] {
    try {
        const { host, pathname, search, hash } = new URL(url);
        return [host.replace(/^www\./, ''), `${pathname === '/' ? '' : pathname}${search}${hash}`];
    } catch {
        return [url, ''];
    }
}

export const withoutScheme = (url: string): string => url.replace(/^https?:\/\//, '');

const WEEK = 7 * 86_400_000;
export type ExpiryState = 'never' | 'later' | 'soon' | 'expired';
export function expiryState(date: ShortlinkRecord['expiryDate'], now = Date.now()): ExpiryState {
    if (date === null || date === undefined) return 'never';
    const left = new Date(date).getTime() - now;
    return left < 0 ? 'expired' : left < WEEK ? 'soon' : 'later';
}
