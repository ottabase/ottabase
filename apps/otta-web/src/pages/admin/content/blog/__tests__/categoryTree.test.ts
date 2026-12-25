import { describe, expect, it } from 'vitest';
import { buildTree, pruneTree, withDescendants } from '../categoryTree';

const item = (id: string, parentId: string | null = null, sortOrder = 0) => ({ id, name: id, parentId, sortOrder });
const shape = (nodes: ReturnType<typeof buildTree>): unknown[] => nodes.map((n) => [n.id, ...shape(n.children)]);

describe('categoryTree', () => {
    it('nests children under parents, in order, then by name', () => {
        const tree = buildTree([item('b', null, 1), item('a', null, 1), item('first'), item('kid', 'a')]);
        expect(shape(tree)).toEqual([['first'], ['a', ['kid']], ['b']]);
    });
    it('never loses a category to a missing parent or a loop', () => {
        expect(shape(buildTree([item('orphan', 'gone')]))).toEqual([['orphan']]);
        expect(shape(buildTree([item('x', 'y'), item('y', 'x')]))).toEqual([['x'], ['y']]);
    });
    it('finds everything a category may not be moved under', () => {
        const all = [item('a'), item('b', 'a'), item('c', 'b'), item('d')];
        expect([...withDescendants(all, 'a')].sort()).toEqual(['a', 'b', 'c']);
    });
    it('keeps the way to a match', () => {
        const tree = buildTree([item('a'), item('b', 'a'), item('d')]);
        expect(shape(pruneTree(tree, (node) => node.id === 'b'))).toEqual([['a', ['b']]]);
    });
});
