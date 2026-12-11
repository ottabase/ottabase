// `users.name` is a nullable column: magic-link, OAuth and password sign-up all create accounts
// before anyone has typed a name. The model's validation has to agree with the column.

import { describe, expect, it } from 'vitest';
import { User } from '../User';

describe('User validation', () => {
    it('accepts an account with no name (null, omitted or blank)', () => {
        const base = { email: 'new@example.test' };
        expect(User.validate({ ...base, name: null }, 'create').errors).toEqual({});
        expect(User.validate(base, 'create').errors).toEqual({});
        expect(User.validate({ ...base, name: '' }, 'create').errors).toEqual({});
    });

    it('still accepts a name, and refuses one that is not text', () => {
        expect(User.validate({ email: 'new@example.test', name: 'Ada' }, 'create').success).toBe(true);
        expect(User.validate({ email: 'new@example.test', name: 42 }, 'create').errors).toHaveProperty('name');
    });

    it('still requires a valid email', () => {
        expect(User.validate({ name: 'Ada' }, 'create').errors).toHaveProperty('email');
        expect(User.validate({ name: 'Ada', email: 'not-an-email' }, 'create').errors.email).toBe(
            'Must be a valid email',
        );
    });
});
