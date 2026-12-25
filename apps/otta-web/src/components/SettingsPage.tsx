/**
 * The person's own pages. `AccountArea` is the frame (one rail for /profile, /security, /sessions, their uploads and any
 * package page that belongs to a person); it stays mounted while they move between them. `SettingsPage` is one page of it:
 * a head and its sections.
 */
import { RailHeading, RailLink, RailList, SectionShell } from '@/components/SectionShell';
import { useSession } from '@/lib/auth';
import { useAccountLinks } from '@/ottabase/components/layout/AccountMenu';
import { PageHeader } from '@ottabase/ui';
import { useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';

/** The pages about the account itself; every other link in the menu's first group is something the person has. */
const ACCOUNT_PATHS = ['/profile', '/security', '/sessions'];

export function AccountArea({ children }: { children: ReactNode }) {
    const { pathname } = useLocation();
    const { user } = useSession();
    const [own = []] = useAccountLinks();
    // While a two-factor policy confines the session, only /security opens: leave the others out.
    const links = user?.twoFactorSetupRequired ? own.filter((link) => link.to === '/security') : own;
    const isCurrent = (to: string) => pathname === to || pathname.startsWith(`${to}/`);
    const page = links.find((link) => isCurrent(link.to))?.label;
    const groups = [
        { label: 'Account', links: links.filter((link) => ACCOUNT_PATHS.includes(link.to)) },
        { label: 'Yours', links: links.filter((link) => !ACCOUNT_PATHS.includes(link.to)) },
    ].filter((group) => group.links.length > 0);

    return (
        <SectionShell
            label="Your account"
            current={page ?? 'Account'}
            trail={[{ label: 'Your account' }, ...(page ? [{ label: page }] : [])]}
            rail={(onNavigate) => (
                <RailList>
                    {groups.map((group) => (
                        <div key={group.label} className="flex flex-col gap-px">
                            <RailHeading>{group.label}</RailHeading>
                            {group.links.map((link) => (
                                <RailLink
                                    key={link.to}
                                    to={link.to}
                                    current={isCurrent(link.to)}
                                    icon={link.icon}
                                    onNavigate={onNavigate}
                                >
                                    {link.label}
                                </RailLink>
                            ))}
                        </div>
                    ))}
                </RailList>
            )}
        >
            {children}
        </SectionShell>
    );
}

export function SettingsPage({
    title,
    description,
    actions,
    children,
}: {
    title: string;
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="flex w-full max-w-3xl flex-col gap-8 pb-12">
            <PageHeader title={title} description={description} actions={actions} />
            {children}
        </div>
    );
}
