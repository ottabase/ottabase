// Hashing, PKCE and token material. Web Crypto only, as in the Worker.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function randomBytes(bytes: number): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(bytes));
}

/** Base62 from random bytes, rejection sampled so no character is favoured. 43 characters carry 256 bits. */
export function randomToken(length: number, random: (bytes: number) => Uint8Array = randomBytes): string {
    let out = '';
    while (out.length < length) {
        for (const byte of random(length * 2)) {
            // 248 = 4 x 62: bytes at or above it would bias the first few letters.
            if (byte < 248) out += ALPHABET[byte % ALPHABET.length];
            if (out.length === length) break;
        }
    }
    return out;
}

async function sha256(value: string): Promise<Uint8Array> {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export async function sha256Hex(value: string): Promise<string> {
    return [...(await sha256(value))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** RFC 7636 S256: BASE64URL(SHA256(ASCII(code_verifier))), no padding. */
export async function pkceS256(verifier: string): Promise<string> {
    const bytes = await sha256(verifier);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** RFC 7636 4.1: 43 to 128 unreserved characters. */
export const CODE_VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
/** An S256 challenge is the base64url of 32 bytes: exactly 43 characters. */
export const CODE_CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;
