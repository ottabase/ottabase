import { checkPassword } from '@ottabase/auth/components';
import { describe, expect, it } from 'vitest';
import * as server from '../../../../worker/lib/utils';
import { isAddressTaken, readSignInRefusal } from '../refusals';

describe('readSignInRefusal', () => {
    it('gives a locked account and an unverified address their own screens', () => {
        expect(readSignInRefusal({ code: 'TOO_MANY_ATTEMPTS', error: 'Wait 15 minutes.' }).kind).toBe('locked');
        expect(readSignInRefusal({ code: 'EMAIL_UNVERIFIED', error: 'Verify first' }).kind).toBe('unverified');
    });

    it('never says which of the two was wrong', () => {
        const refusal = readSignInRefusal({ code: 'INVALID_CREDENTIALS', error: 'Invalid email or password' });
        expect(refusal).toEqual({ kind: 'said', message: 'Email and password do not match. Check both.' });
    });

    it('shows what it does not know as it came, and something when nothing came', () => {
        expect(readSignInRefusal({ error: 'Lockdown enforced' })).toEqual({
            kind: 'said',
            message: 'Lockdown enforced',
        });
        expect(readSignInRefusal({})).toMatchObject({ kind: 'said' });
    });

    it('knows a taken address', () => {
        expect(isAddressTaken({ code: 'EMAIL_EXISTS' })).toBe(true);
        expect(isAddressTaken({})).toBe(false);
    });
});

describe('the password line', () => {
    it.each([
        '',
        'short',
        'alllowercase1!',
        'ALLUPPERCASE1!',
        'NoNumbers!',
        'NoSymbol12',
        'Aa1!',
        'Local-only1!',
        'Pass word 9',
    ])('is finished for %j exactly when the server takes it', (password) => {
        expect(checkPassword(password).accepted).toBe(server.isStrongPassword(password));
    });
});
