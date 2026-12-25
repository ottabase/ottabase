import type { AuthRefusal } from '@ottabase/auth';

/** A refusal as the auth client hands it over: the server's code, and its sentence. */
type Refused = Pick<AuthRefusal, 'code'> & { error?: string };

/** What a refused sign-in means for the page. */
export type SignInRefusal =
    | { kind: 'locked' }
    | { kind: 'unverified' }
    /** Said under the password, never which of the two was wrong. */
    | { kind: 'said'; message: string };

export function readSignInRefusal({ code, error }: Refused): SignInRefusal {
    if (code === 'TOO_MANY_ATTEMPTS') return { kind: 'locked' };
    if (code === 'EMAIL_UNVERIFIED') return { kind: 'unverified' };
    if (code === 'INVALID_CREDENTIALS') {
        return { kind: 'said', message: 'Email and password do not match. Check both.' };
    }
    return { kind: 'said', message: error || 'You were not signed in. Try again.' };
}

/** True when sign-up was refused because the address has an account: that belongs beside the address. */
export const isAddressTaken = ({ code }: Refused): boolean => code === 'EMAIL_EXISTS';
