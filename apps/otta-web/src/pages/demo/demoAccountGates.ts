// Kept apart from demoItems.ts (and its icons): the router imports this into the entry chunk.

/**
 * A demo with a part that needs a free account, because it runs on metered Cloudflare infrastructure. A visitor sees the
 * page itself, working on a sample, and only that part asks. The worker routes behind it require a session either way.
 */
export interface DemoAccountGate {
    /** What the account is for, as the first half of a sentence that goes on with ", so it asks for a free account". */
    because: string;
}

/** Keyed by route path. Drives the router's gate and the "Free account" mark in the gallery. */
export const DEMO_ACCOUNT_GATES: Record<string, DemoAccountGate> = {
    '/demo/cloudflare/realtime': { because: 'A room of your own is a Durable Object on Cloudflare' },
    '/demo/cloudflare/screenshot': { because: 'Taking a picture starts a browser on Cloudflare' },
    '/demo/cloudflare/ai': { because: 'An answer from a model is a paid call through AI Gateway' },
    '/demo/cloudflare/pdf/playground': { because: 'Printing starts a browser on Cloudflare' },
    '/demo/cloudflare/file-upload': { because: 'An upload is kept in this app’s bucket on R2' },
};
