import { ApiError } from '@ottabase/api';
import { describe, expect, it } from 'vitest';
import { saveProblem } from '../saveProblem';

const failure = (status: number, message: string) => new ApiError({ error: message, status });

describe('saveProblem', () => {
    it('explains a conflict and passes on the reason for a refusal', () => {
        expect(saveProblem(failure(409, 'Conflict'))?.title).toBe('Someone else saved this post');
        expect(saveProblem(failure(403, 'Only an editor can publish.'))?.message).toBe('Only an editor can publish.');
        expect(saveProblem(failure(422, 'That address is taken.'))?.message).toBe('That address is taken.');
    });

    it('leaves the rest to the toast', () => {
        expect(saveProblem(failure(500, 'The database is busy.'))).toBeNull();
        expect(saveProblem(new Error('offline'))).toBeNull();
    });
});
