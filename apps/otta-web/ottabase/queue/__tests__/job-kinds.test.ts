import { describe, expect, it } from 'vitest';
import { packages } from '../../packages';
import { queueJobKinds } from '../job-kinds';

describe('queueJobKinds', () => {
    it('lists what the registry can run, no more and no less, and has words for all that ships', () => {
        const kinds = queueJobKinds();
        expect(kinds.map((kind) => kind.type)).toEqual(Object.keys(packages.queue()).sort());
        expect(kinds.filter((kind) => !kind.description)).toEqual([]);
    });
});
