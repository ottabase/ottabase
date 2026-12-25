import { PLATFORM_ORG_SENTINEL } from '@ottabase/config';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrganizationSwitcher } from '../OrganizationSwitcher';

const { navigate, state } = vi.hoisted(() => ({
    navigate: vi.fn(),
    state: { orgs: [] as { id: string; name: string }[], platformAdmin: false },
}));

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/hooks/useRBAC', () => ({ useOrganizations: () => ({ data: state.orgs, isLoading: false }) }));
vi.mock('@/lib/auth', () => ({
    useSession: () => ({ user: { id: 'u1' } }),
    isPlatformAdmin: () => state.platformAdmin,
}));

const some = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `org-${i}`, name: `Bakery ${i}` }));
const openIt = () => fireEvent.click(screen.getByRole('combobox', { name: /^Organization:/ }));

describe('OrganizationSwitcher', () => {
    beforeEach(() => {
        navigate.mockReset();
        state.orgs = some(2);
        state.platformAdmin = false;
    });

    it('names the current one and hands over the chosen one', () => {
        const onOrgChange = vi.fn();
        render(<OrganizationSwitcher currentOrgId="org-0" onOrgChange={onOrgChange} />);
        openIt();
        expect(screen.getByRole('combobox', { name: 'Organization: Bakery 0' })).toBeTruthy();
        // Nothing to search in a list of two: the field is there for the arrow keys and takes no text
        expect(screen.getByPlaceholderText('Find an organization')).toHaveAttribute('readonly');
        expect(screen.queryByText('Platform')).toBeNull();
        fireEvent.click(screen.getByRole('option', { name: 'Bakery 1' }));
        expect(onOrgChange).toHaveBeenCalledWith('org-1');
    });

    it('can be searched once the list is long, and keeps its last two rows while searching', () => {
        // An id is not a name: "bakery" in one must not bring it up
        state.orgs = [...some(20), { id: 'bakery-17-old', name: 'Tidewater' }];
        render(<OrganizationSwitcher currentOrgId="org-3" />);
        openIt();
        fireEvent.change(screen.getByPlaceholderText('Find an organization'), { target: { value: 'bakery 17' } });
        expect(screen.getByRole('option', { name: 'Bakery 17' })).toBeTruthy();
        expect(screen.queryByRole('option', { name: 'Bakery 2' })).toBeNull();
        expect(screen.queryByRole('option', { name: 'Tidewater' })).toBeNull();
        fireEvent.click(screen.getByRole('option', { name: 'Settings of Bakery 3' }));
        expect(navigate).toHaveBeenCalledWith({ to: '/admin/access/organizations/org-3/settings' });
    });

    it('offers the platform to those who run it, even before there is an organization', () => {
        state.orgs = [];
        state.platformAdmin = true;
        const onOrgChange = vi.fn();
        render(<OrganizationSwitcher onOrgChange={onOrgChange} />);
        openIt();
        fireEvent.click(screen.getByRole('option', { name: 'Platform' }));
        expect(onOrgChange).toHaveBeenCalledWith(PLATFORM_ORG_SENTINEL);
    });

    describe('from the keyboard', () => {
        // jsdom draws nothing, so it has no way to scroll
        beforeAll(() => {
            HTMLElement.prototype.scrollIntoView ??= () => undefined;
        });
        const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
        const lit = () => screen.getAllByRole('option').find((option) => option.dataset.selected === 'true');

        it.each([2, 9])('opens where you are and reaches everything, with %i organizations', (count) => {
            state.orgs = some(count);
            state.platformAdmin = true;
            const onOrgChange = vi.fn();
            render(<OrganizationSwitcher currentOrgId="org-1" onOrgChange={onOrgChange} />);
            openIt();
            expect(screen.getByRole('dialog', { name: 'Organizations' }).contains(document.activeElement)).toBe(true);
            expect(lit()).toHaveTextContent('Bakery 1');

            // Once round, from the current one back to it
            const seen = [];
            for (let i = 0; i < count + 3; i++) {
                seen.push(lit()!.textContent);
                press('ArrowDown');
            }
            expect(lit()).toHaveTextContent('Bakery 1');
            expect(new Set(seen)).toEqual(
                new Set([
                    'Platform',
                    ...some(count).map((org) => org.name),
                    'Settings of Bakery 1',
                    'New organization',
                ]),
            );

            press('ArrowUp');
            press('ArrowUp');
            expect(lit()).toHaveTextContent('Platform');
            press('Enter');
            expect(onOrgChange).toHaveBeenCalledWith(PLATFORM_ORG_SENTINEL);
        });

        it('makes a new organization', () => {
            render(<OrganizationSwitcher currentOrgId="org-0" />);
            openIt();
            press('ArrowUp');
            expect(lit()).toHaveTextContent('New organization');
            press('Enter');
            expect(navigate).toHaveBeenCalledWith({ to: '/admin/access/organizations/new' });
        });
    });

    it('is the way to a first organization for anyone else', () => {
        state.orgs = [];
        render(<OrganizationSwitcher />);
        fireEvent.click(screen.getByRole('button', { name: 'New organization' }));
        expect(navigate).toHaveBeenCalledWith({ to: '/admin/access/organizations/new' });
    });
});
