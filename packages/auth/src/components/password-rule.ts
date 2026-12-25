/** The shortest password the sign-up, reset and change routes accept. */
export const PASSWORD_MIN_LENGTH = 8;

const KINDS: Array<{ needs: string; test: RegExp }> = [
    { needs: 'a capital letter', test: /[A-Z]/ },
    { needs: 'a small letter', test: /[a-z]/ },
    { needs: 'a number', test: /\d/ },
    { needs: 'a symbol', test: /[^A-Za-z0-9]/ },
];

export interface PasswordCheck {
    /** Every rule is met: the server will take it. */
    accepted: boolean;
    /** What is still missing, in words: "3 more characters", "a number". */
    missing: string[];
    /** 0 to 1, moving with every character that helps. 1 only when `accepted`. */
    progress: number;
}

/**
 * The rule the server enforces on a new password (8 characters, both cases, a number, a symbol), as something a form can
 * draw and explain. It says what would be refused, not how hard a password is to guess.
 */
export function checkPassword(password: string): PasswordCheck {
    const short = Math.max(PASSWORD_MIN_LENGTH - password.length, 0);
    const absent = KINDS.filter((kind) => !kind.test.test(password));
    const missing = [
        ...(short > 0 ? [`${short} more ${short === 1 ? 'character' : 'characters'}`] : []),
        ...absent.map((kind) => kind.needs),
    ];
    const accepted = missing.length === 0;
    // Length is half of the way, one character at a time; the four kinds are the other half
    const way = (1 - short / PASSWORD_MIN_LENGTH) * 0.5 + (1 - absent.length / KINDS.length) * 0.5;
    return { accepted, missing, progress: accepted ? 1 : password ? Math.min(way, 0.95) : 0 };
}

/** "a number", "a number and a symbol", "a capital letter, a number and a symbol". */
export function inWords(parts: string[]): string {
    return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
