import { LinkTabs } from '@/components/LinkTabs';
import { PageHeader } from '@ottabase/ui';
import type { ReactNode } from 'react';

/** The head of the two views of one thing: the roles, and the grid of what each may do. */
export function RbacHeader({ actions }: { actions?: ReactNode }) {
    return (
        <div className="flex flex-col gap-5">
            <PageHeader
                title="Roles and permissions"
                description="A role is a named set of permissions. People get one in each organization they belong to."
                actions={actions}
            />
            <LinkTabs
                label="Roles and permissions"
                items={[
                    { to: '/admin/access/rbac/roles', label: 'Roles', also: '/admin/access/rbac' },
                    { to: '/admin/access/rbac/permissions', label: 'Permissions' },
                ]}
            />
        </div>
    );
}
