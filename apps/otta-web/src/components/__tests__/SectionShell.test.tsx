import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useAppBrand', () => ({ useAppBrand: () => ({ name: 'Test App' }) }));
vi.mock('@ottabase/ottalayout/react', () => ({ useLayoutMeta: () => undefined, SlotContent: () => null }));
vi.mock('@tanstack/react-router', () => ({
    useLocation: () => ({ pathname: '/admin/people/users' }),
    Link: ({ to, children, activeOptions: _match, ...props }: any) => (
        <a href={to} {...props}>
            {children}
        </a>
    ),
}));

import { RailFilter, RailLink, RailList, SectionShell } from '../SectionShell';
import { usePageTitle } from '../SEOHead';

const PAGES = ['Users', 'Roles', 'Audit log'];

/** An area as the admin and the demos build one: a rail with a filter over its links. */
function Area() {
    const [query, setQuery] = useState('');
    return (
        <SectionShell
            label="Admin"
            current="Users"
            rail={(close) => (
                <>
                    <RailFilter label="Filter pages" value={query} onChange={setQuery} />
                    <RailList>
                        {PAGES.filter((page) => page.toLowerCase().includes(query.toLowerCase())).map((page) => (
                            <RailLink key={page} to={`/admin/${page}`} current={page === 'Users'} onNavigate={close}>
                                {page}
                            </RailLink>
                        ))}
                    </RailList>
                </>
            )}
        >
            <h1>Users</h1>
        </SectionShell>
    );
}

/** The panel a phone opens the rail in. */
function openPanel() {
    fireEvent.click(screen.getByRole('button', { name: /Admin/ }));
    return screen.getByRole('dialog', { name: 'Admin' });
}

describe('SectionShell', () => {
    it('names the browser tab after the page it is on', () => {
        render(<Area />);
        expect(document.title).toBe('Users | Test App');
    });

    it('leaves the name to a page that has its own, and takes it back when that page goes', () => {
        const Missing = () => {
            usePageTitle('Page not found');
            return <h1>Page not found</h1>;
        };
        const area = (missing: boolean) => (
            <SectionShell label="Admin" current="Overview" rail={() => null}>
                {missing ? <Missing /> : <h1>Overview</h1>}
            </SectionShell>
        );
        const { rerender, unmount } = render(area(true));
        expect(document.title).toBe('Page not found | Test App');
        rerender(area(false));
        expect(document.title).toBe('Overview | Test App');
        rerender(area(true));
        expect(document.title).toBe('Page not found | Test App');
        unmount();
        expect(document.title).toBe('Test App');
    });

    it('empties the filter on the first Escape and closes the panel on the second', async () => {
        render(<Area />);
        const panel = openPanel();
        await waitFor(() => expect(document.activeElement).toBe(panel));

        const filter = within(panel).getByRole('textbox', { name: 'Filter pages' });
        filter.focus();
        fireEvent.change(filter, { target: { value: 'rol' } });
        expect(within(panel).getAllByRole('link')).toHaveLength(1);

        fireEvent.keyDown(filter, { key: 'Escape', code: 'Escape' });
        expect(filter).toHaveValue('');
        expect(within(panel).getAllByRole('link')).toHaveLength(PAGES.length);

        fireEvent.keyDown(filter, { key: 'Escape', code: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('closes the panel when a page is chosen', () => {
        render(<Area />);
        fireEvent.click(within(openPanel()).getByRole('link', { name: 'Roles' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});
