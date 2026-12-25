// @vitest-environment jsdom
import type { RoleRecord } from '@/types/rbac';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to, search }: { children: ReactNode; to: string; search?: { find: string } }) => (
        <a href={`${to}?find=${search?.find}`}>{children}</a>
    ),
}));
vi.mock('@ottabase/ui-code-highlight', () => ({ CodeBlock: ({ code }: { code: string }) => <pre>{code}</pre> }));

import { AccessQuestion } from '../AccessQuestion';

const roles = [
    { id: '1', name: 'admin', displayName: 'admin', permissions: ['posts:*'], isSystem: true },
    { id: '2', name: 'viewer', displayName: 'viewer', permissions: ['posts:read'], isSystem: true },
    { id: '3', name: 'editor', displayName: 'editor', permissions: ['posts:delete'], isSystem: true },
    { id: '4', name: 'helper', displayName: 'helper', permissions: ['posts:read'], isSystem: false },
] as unknown as RoleRecord[];
const at = (grantedRoles: string[]) => [{ organizationId: 'o', organizationName: 'Acme', role: 'admin', grantedRoles }];
const answer = () => document.querySelector('p[aria-live]')!.textContent;

afterEach(cleanup);

describe('AccessQuestion', () => {
    it('says no to an admin of the team who was never granted a role, as the server does', () => {
        render(<AccessQuestion userId="u1" name="Mara" organizations={at([])} roles={roles} />);
        expect(answer()).toMatch(
            /^No\. They are on the team, but that is only their place\. Nobody gave them permissions there\./,
        );
        expect(screen.getByText(/Roles that do: editor, admin/)).toBeTruthy();
    });

    it('answers from the granted role, and names the permission behind it', () => {
        render(<AccessQuestion userId="u1" name="Mara" organizations={at(['viewer', 'editor'])} roles={roles} />);
        expect(answer()).toBe('Yes. The editor role holds posts:delete.');
    });

    it('says when the answer comes from the whole platform', () => {
        render(<AccessQuestion userId="u1" name="Mara" organizations={at([])} roles={roles} systemRoles={['admin']} />);
        expect(answer()).toBe(
            'Yes. The admin role, held over the whole platform, holds posts:*, which covers posts:delete.',
        );
    });

    it('offers to mend a no where it breaks: with code when there is no role to change', () => {
        render(<AccessQuestion userId="u1" name="Mara" organizations={at([])} roles={roles} />);
        fireEvent.click(screen.getByRole('button', { name: 'Give a role' }));
        // The role that would do and allows the least, for this person, in this organization
        const code = document.querySelector('pre')!.textContent;
        expect(code).toContain("User.find('u1')");
        expect(code).toContain("name: 'editor'");
        expect(code).toContain("    'o',\n);");
    });

    it('leads to the role when it is one of your own, and never offers to change a built-in one', () => {
        const { unmount } = render(
            <AccessQuestion userId="u1" name="Mara" organizations={at(['helper'])} roles={roles} />,
        );
        expect(screen.getByRole('link', { name: 'Change helper' })).toHaveAttribute(
            'href',
            '/admin/access/rbac/permissions?find=posts:delete',
        );
        unmount();
        render(<AccessQuestion userId="u1" name="Mara" organizations={at(['viewer'])} roles={roles} />);
        expect(screen.queryByRole('link')).toBeNull();
        expect(screen.getByRole('button', { name: 'Give another role' })).toBeTruthy();
    });

    it('shows no ID while the names of the organizations load', () => {
        const waiting = [{ organizationId: 'f3473266-c339', organizationName: null, grantedRoles: [] }];
        render(<AccessQuestion userId="u1" name="Mara" organizations={waiting} roles={roles} />);
        expect(document.body.textContent).not.toContain('f3473266');
    });
});
