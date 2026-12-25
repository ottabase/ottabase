import type { CrudHubModelDescriptor } from '@ottabase/ottaorm';
import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrudHubDirectory } from '../components/crudhub/CrudHubDirectory';
import type { CrudHubFound, CrudHubRecent } from '../components/crudhub/useCrudHub';

const model = (entity: string, extra: Partial<CrudHubModelDescriptor> = {}) =>
    ({
        entity,
        tableName: entity,
        displayName: entity,
        displayNamePlural: entity[0].toUpperCase() + entity.slice(1),
        packageName: '@ottabase/ottablog',
        packageType: 'package',
        scope: 'org',
        readOnly: false,
        primaryKey: 'id',
        fields: {},
        actions: [],
        ...extra,
    }) as CrudHubModelDescriptor;

const RECENT: CrudHubRecent = {
    models: [
        { entity: 'tags', total: 0, last: null },
        { entity: 'posts', total: 1, last: { id: 'p1', title: 'Old news', at: 1000, by: null, changedBy: null } },
        { entity: 'series', total: null, last: null },
        { entity: 'categories', total: 4, last: { id: 'c1', title: 'Craft', at: 9000, by: 'Ann', changedBy: null } },
    ],
};
const FOUND: CrudHubFound = {
    results: [
        {
            entity: 'categories',
            records: [{ id: 'c1', title: 'Craft', at: 9000, by: 'Ann', changedBy: null }],
            more: false,
        },
        {
            entity: 'posts',
            records: [{ id: 'p 2', title: 'Slow craft', at: 1000, by: null, changedBy: null }],
            more: true,
        },
    ],
    failed: ['series'],
};

const apiClient = vi.fn(async (url: string) => (url.includes('/_search') ? FOUND : RECENT));
const onNavigate = vi.fn();
const onQueryChange = vi.fn();
const open = () =>
    render(
        <OttaQueryProvider apiClient={apiClient as never} visibilityScope="test">
            <CrudHubDirectory
                models={['tags', 'posts', 'series', 'categories'].map((entity) => model(entity))}
                onNavigate={onNavigate}
                onQueryChange={onQueryChange}
            />
        </OttaQueryProvider>,
    );

beforeEach(() => vi.clearAllMocks());

describe('CrudHubDirectory', () => {
    it('puts the model that changed last on top, with one request for all of them', async () => {
        open();
        await screen.findAllByText('Old news');
        const rows = screen.getAllByRole('row').slice(1);
        expect(rows.map((row) => within(row).getAllByRole('link')[0].textContent)).toEqual([
            'Categories',
            'Posts',
            'Tags',
            'Series',
        ]);
        // Whose it is, and that it changed: not that she changed it
        expect(rows[0].textContent).toContain('by Ann, changed ');
        expect(rows[2].textContent).toContain('Nothing in it yet');
        // Not read is not zero
        expect(rows[3].textContent).toContain('Not known');
        expect(rows[3].textContent).not.toContain('0');
        expect(apiClient).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getAllByRole('link', { name: 'Old news' })[0]);
        expect(onNavigate).toHaveBeenCalledWith('/admin/crudhub/posts/p1');
    });

    it('searches every model, and the arrows and Enter open a record without leaving the box', async () => {
        open();
        const box = screen.getByRole('textbox', { name: 'Search every record' });
        fireEvent.change(box, { target: { value: 'craft' } });
        const all = await screen.findByRole('link', { name: 'See all in Posts' });
        expect(all.getAttribute('href')).toBe('/admin/crudhub/posts?q=craft');
        expect(screen.getByText(/Series could not be searched just now/)).toBeTruthy();
        expect(onQueryChange).toHaveBeenCalledWith('craft');

        fireEvent.keyDown(box, { key: 'ArrowDown' });
        fireEvent.keyDown(box, { key: 'Enter' });
        expect(onNavigate).toHaveBeenLastCalledWith('/admin/crudhub/posts/p%202');
        fireEvent.keyDown(box, { key: 'ArrowDown' });
        fireEvent.keyDown(box, { key: 'Enter' });
        expect(onNavigate).toHaveBeenLastCalledWith('/admin/crudhub/categories/c1');
    });

    it('does not say there is nothing when a model could not be searched', async () => {
        apiClient.mockImplementation(async (url: string) =>
            url.includes('/_search') ? { results: [], failed: ['series'] } : RECENT,
        );
        open();
        fireEvent.change(screen.getByRole('textbox', { name: 'Search every record' }), { target: { value: 'craft' } });
        expect(
            await screen.findByText(/Series could not be searched just now, and nothing was found in the rest/),
        ).toBeTruthy();
        expect(screen.queryByText(/No record holds/)).toBeNull();
        expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    });

    it('finds a model by its name at once, before the records are here', () => {
        open();
        const box = screen.getByRole('textbox', { name: 'Search every record' });
        fireEvent.change(box, { target: { value: 'tag' } });
        fireEvent.keyDown(box, { key: 'Enter' });
        expect(onNavigate).toHaveBeenCalledWith('/admin/crudhub/tags');
    });
});
