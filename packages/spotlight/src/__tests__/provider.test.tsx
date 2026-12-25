import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSpotlightContext } from '../context';
import { SpotlightProvider } from '../SpotlightProvider';
import { createApiSearchHandler } from '../utils/api-helpers';

function Opener() {
    const { setOpen } = useSpotlightContext();
    return (
        <button type="button" onClick={() => setOpen(true)}>
            Search
        </button>
    );
}

describe('SpotlightProvider', () => {
    it('reports every opening and closing once, whoever caused it', () => {
        const onOpenChange = vi.fn();
        render(
            <SpotlightProvider shortcuts={['mod+k']} onOpenChange={onOpenChange}>
                <Opener />
            </SpotlightProvider>,
        );
        expect(onOpenChange).not.toHaveBeenCalled();

        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(onOpenChange.mock.calls).toEqual([[true]]);
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        expect(onOpenChange.mock.calls).toEqual([[true], [false]]);

        act(() => screen.getByText('Search').click());
        expect(onOpenChange.mock.calls).toEqual([[true], [false], [true]]);
    });
});

describe('createApiSearchHandler', () => {
    it("hands the search's signal to the client, so an outdated one stops", async () => {
        const api = vi.fn(async () => [{ id: '1' }]);
        const search = createApiSearchHandler<{ id: string }>({
            api: api as never,
            endpoint: '/api/search',
            transform: (item) => ({ id: item.id, label: item.id, onSelect: () => {} }),
        });
        const { signal } = new AbortController();
        await search('milk', signal);
        expect(api).toHaveBeenCalledWith('/api/search', { params: { q: 'milk' }, signal });
    });
});
