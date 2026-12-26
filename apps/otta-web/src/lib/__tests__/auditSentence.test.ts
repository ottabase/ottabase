import { describe, expect, it, vi } from 'vitest';
import { auditRuns, auditSentence, auditWho } from '../auditSentence';

vi.mock('@/ottabase/config/packages', () => ({
    CLIENT_PACKAGES: [
        { key: 'core' },
        { key: 'ledger', audit: { 'ledger.row.insert': ['added a row to {thing}', 'could not add a row to {thing}'] } },
    ],
}));

const say = (action: string, resource_type: string, status: 'success' | 'failure' = 'success') =>
    auditSentence({ action, resource_type, status });

describe('auditSentence', () => {
    it('finishes a sentence that starts with a person', () => {
        expect(say('invite', 'organization_member')).toBe('invited a member');
        expect(say('revoke', 'api_key')).toBe('revoked an API key');
        expect(say('update', 'posts')).toBe('changed posts');
        expect(say('brand.kit.update', 'brand')).toBe('changed a brand kit');
    });

    it('says when it was refused or failed', () => {
        expect(say('login', 'auth')).toBe('signed in');
        expect(say('login', 'auth', 'failure')).toBe('could not sign in');
        expect(say('vault.backup', 'vault', 'failure')).toBe('could not back up the vault');
        expect(say('delete', 'role', 'failure')).toBe('could not delete a role');
    });

    it('names the record someone was refused', () => {
        const refusal = { action: 'security_violation', resource_type: 'rls_security', status: 'failure' } as const;
        expect(auditSentence({ ...refusal, resource_id: 'post_versions' })).toBe('was refused post versions');
        expect(auditSentence(refusal)).toBe('was refused a record');
    });

    it('says which table went, and never that the database did', () => {
        const drop = { action: 'delete', resource_type: 'database', status: 'success' } as const;
        expect(auditSentence({ ...drop, resource_id: 'old_posts' })).toBe('dropped the table old_posts');
        expect(auditSentence({ ...drop, resource_id: 'posts/a/b' })).toBe('deleted a row from posts');
        expect(auditSentence({ ...drop, status: 'failure', resource_id: 'posts' })).toBe(
            'could not drop the table posts',
        );
        expect(auditSentence(drop)).toBe('dropped a table or deleted a row');
        expect(say('create', 'licence')).toBe('created a license');
    });

    it('uses the words a package brings for its own actions', () => {
        expect(say('ledger.row.insert', 'table:post_versions')).toBe('added a row to post versions');
        expect(say('ledger.row.insert', 'database', 'failure')).toBe('could not add a row to the database');
    });

    it('says when an assistant or a script did it', () => {
        expect(say('agent:list_records', 'posts')).toBe('used the agent tool list records');
        expect(say('agent:list_records', 'posts', 'failure')).toBe('was refused the agent tool list records');
    });

    it('keeps an action it does not know readable', () => {
        expect(say('reticulate', 'media_files')).toBe('reticulate media files');
    });
});

describe('auditWho', () => {
    it('never puts on the app what a person did', () => {
        const entry = { action: 'update', user_id: '', user_email: null };
        expect(auditWho({ ...entry, user_id: '0190abcd-12ef', user_email: 'ada@example.com' })).toBe('ada@example.com');
        expect(auditWho({ ...entry, user_id: '0190abcd-12ef' })).toBe('Account 0190abcd');
        expect(auditWho({ ...entry, action: 'security_violation' })).toBe('A visitor');
        expect(auditWho({ ...entry, action: 'login' })).toBe('Someone');
        expect(auditWho(entry)).toBe('The app');
    });
});

describe('auditRuns', () => {
    const entry = (id: number, action: string, user_email = 'mara@example.com') =>
        ({ id, action, user_email, resource_type: 'database', resource_id: null, status: 'success' }) as const;

    it('folds only neighbours that say the same, and keeps the newest', () => {
        const runs = auditRuns([
            entry(5, 'migrate'),
            entry(4, 'migrate'),
            entry(3, 'migrate', 'ana@example.com'),
            entry(2, 'login'),
            entry(1, 'migrate'),
        ]);
        expect(runs.map((run) => [run.entry.id, run.times])).toEqual([
            [5, 2],
            [3, 1],
            [2, 1],
            [1, 1],
        ]);
        expect(runs[0].entries.map((one) => one.id)).toEqual([5, 4]);
    });

    it('folds by what is shown when that is more than the sentence', () => {
        const runs = auditRuns([entry(3, 'migrate'), entry(2, 'migrate'), entry(1, 'migrate')], ({ id }) =>
            id > 1 ? 'late' : 'early',
        );
        expect(runs.map((run) => run.times)).toEqual([2, 1]);
    });
});
