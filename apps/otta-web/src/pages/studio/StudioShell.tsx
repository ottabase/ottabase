/**
 * Studio Shell: the writing-first editorial surface at /studio.
 *
 * Deliberately NOT a second admin: same session, same ProtectedRoute machinery, same blog pages, in the frame every area
 * shares. Gated by content permissions (posts:*), never by org:admin or platform admin, so authors and editors get a
 * workspace without seeing the control plane.
 */
import { RailLink, RailList, SectionShell, type Crumb } from '@/components/SectionShell';
import { useBlogSections } from '@/pages/admin/content/blog/BlogAdminNav';
import { useLocation } from '@tanstack/react-router';
import { ArrowUpRight, PenLine } from 'lucide-react';
import type { ReactNode } from 'react';

export function StudioShell({ children }: { children: ReactNode }) {
    const { pathname } = useLocation();
    const sections = useBlogSections();
    const writing = pathname === '/studio/new' || pathname.endsWith('/edit');
    const current = sections.find((section) => section.current);
    const label = writing ? (pathname === '/studio/new' ? 'New' : 'Edit') : (current?.label ?? 'Studio');
    const trail: Crumb[] = [
        { label: 'Studio', to: '/studio' },
        ...(writing ? [{ label: 'Posts', to: '/studio' }] : []),
        { label },
    ];

    return (
        <SectionShell
            label="Studio"
            current={label}
            trail={trail}
            rail={(onNavigate) => (
                <RailList>
                    <RailLink
                        to="/studio/new"
                        current={pathname === '/studio/new'}
                        icon={PenLine}
                        onNavigate={onNavigate}
                    >
                        New post
                    </RailLink>
                    <div aria-hidden="true" className="mx-3 my-2 h-px bg-border" />
                    {sections.map((section) => (
                        <RailLink
                            key={section.to}
                            to={section.to}
                            current={section.current && !writing}
                            icon={section.icon}
                            onNavigate={onNavigate}
                        >
                            {section.label}
                        </RailLink>
                    ))}
                    <div aria-hidden="true" className="mx-3 my-2 h-px bg-border" />
                    <RailLink to="/blog" current={false} icon={ArrowUpRight} onNavigate={onNavigate}>
                        View the blog
                    </RailLink>
                </RailList>
            )}
        >
            {children}
        </SectionShell>
    );
}
