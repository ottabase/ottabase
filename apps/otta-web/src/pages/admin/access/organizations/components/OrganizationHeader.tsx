import { usePageName } from '@/hooks/usePageName';
import { LinkTabs } from '@/components/LinkTabs';
import { useOrganization } from '@/hooks/useRBAC';
import { organizationIdAtom } from '@/ottabase/state/appState';
import { PageHeader, setStorageValue, Skeleton, toast } from '@ottabase/ui';
import { useNavigate } from '@tanstack/react-router';
import { useAtom } from 'jotai';
import { useEffect, type ReactNode } from 'react';
import { OrganizationStatusChip, planName } from './organization-words';

const CURRENT_ORG_KEY = 'ottabase.current-org-id';

/** What the switch below left, until the new organization's name is known. Outside React: a switch starts a new cache. */
let left: string | null = null;

/**
 * Opening an organization makes it the current one, as the switcher does (lib/auth reads the same stored value). That
 * moves everything the person does next, so it is said, with the way back.
 */
export function useCurrentOrganization(organizationId: string) {
    const [current, setCurrent] = useAtom(organizationIdAtom);
    const { data: org } = useOrganization(organizationId);
    const navigate = useNavigate();
    const name = org?.id === organizationId ? org.name : undefined;

    useEffect(() => {
        if (!organizationId || current === organizationId) return;
        if (current) left = current;
        setCurrent(organizationId);
        setStorageValue(CURRENT_ORG_KEY, organizationId);
        // Only when a page opens: switching in the header while it is open is a choice of its own
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [organizationId]);

    useEffect(() => {
        if (!name || !left) return;
        const before = left;
        left = null;
        const page = window.location.pathname;
        toast.info(`You are now working in ${name}`, {
            id: 'working-in',
            action: {
                label: 'Go back',
                onClick: async () => {
                    // Off this page first: open, it would only choose itself again
                    if (window.location.pathname.includes(organizationId)) {
                        await navigate({ to: '/admin/access/organizations' });
                        // The person stayed, to save what they had changed
                        if (window.location.pathname === page) return;
                    }
                    setCurrent(before);
                    setStorageValue(CURRENT_ORG_KEY, before);
                },
            },
        });
    }, [name, organizationId, navigate, setCurrent]);
}

/** The head of an organization's pages: its name, and the tabs between its members and its settings. */
export function OrganizationHeader({ organizationId, actions }: { organizationId: string; actions?: ReactNode }) {
    const { data: org, isLoading } = useOrganization(organizationId);
    usePageName(org?.name);
    const base = `/admin/access/organizations/${organizationId}`;
    return (
        <div className="flex flex-col gap-5">
            <PageHeader
                title={org ? org.name : isLoading ? <Skeleton className="h-8 w-56" /> : 'Organization'}
                description={
                    org ? (
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-mono text-sm">{org.slug}</span>
                            <span>{planName(org.plan)} plan</span>
                            {org.status !== 'active' && <OrganizationStatusChip status={org.status} />}
                        </span>
                    ) : undefined
                }
                actions={actions}
            />
            <LinkTabs
                label="Organization"
                items={[
                    { to: `${base}/members`, label: 'Members' },
                    { to: `${base}/settings`, label: 'Settings' },
                ]}
            />
        </div>
    );
}
