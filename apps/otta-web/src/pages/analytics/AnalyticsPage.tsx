import { PACKAGE_ROUTES, PACKAGES_ENABLED } from '@/ottabase/config';
import { Button, PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '@ottabase/ui';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Link2, Users } from 'lucide-react';
import { AnalyticsReport, type AnalyticsSource } from './AnalyticsReport';

type Tab = 'core' | 'shortlinks' | 'referrals';

const FIRST_EVENT = `await fetch('/api/analytics/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'signup_click' }),
});`;

const EVENTS: AnalyticsSource = {
    key: 'core',
    endpoint: '/api/analytics/core',
    groupBy: 'event',
    filterParam: 'event',
    unit: ['event', 'events'],
    subject: (event) => (event === 'page_view' ? 'Page views' : event ? `${event} events` : 'Events'),
    namesTitle: 'What happened',
    nameColumn: 'Event',
    findLabel: 'Find an event',
    renderName: (name) => <span className="font-mono text-[0.8125rem]">{name}</span>,
    first: {
        text: 'Send one from your site and it is counted here a minute later. Nothing to declare first.',
        code: FIRST_EVENT,
    },
};

const SHORTLINKS: AnalyticsSource = {
    key: 'shortlinks',
    endpoint: '/api/shortlinks/analytics',
    groupBy: 'shortCode',
    filterParam: 'shortCode',
    unit: ['click', 'clicks'],
    subject: (code) => (code ? `Clicks on /${code}` : 'Shortlink clicks'),
    namesTitle: 'Which links',
    nameColumn: 'Shortlink',
    findLabel: 'Find a short code',
    renderName: (name) => <span className="font-mono text-[0.8125rem]">/{name}</span>,
    first: {
        text: 'Share a shortlink. Its first click shows up here a minute later.',
        action: (
            <Button asChild>
                <Link to="/admin/growth/shortlinks">Make a shortlink</Link>
            </Button>
        ),
    },
    manage: (
        <Button variant="outline" size="sm" className="self-start" asChild>
            <Link to="/admin/growth/shortlinks">
                <Link2 className="draw-line" />
                Manage shortlinks
            </Link>
        </Button>
    ),
};

// The referral dashboard is the referrals package's page, mounted from its client descriptor.
const referralsPage = PACKAGE_ROUTES.find((route) => route.pkg === 'referrals');

const REFERRALS: AnalyticsSource = {
    key: 'referrals',
    endpoint: '/api/referrals/analytics',
    groupBy: 'referralCode',
    filterParam: 'referralCode',
    unit: ['click', 'clicks'],
    subject: (code) => (code ? `Clicks from ${code}` : 'Referral clicks'),
    namesTitle: 'Whose links',
    nameColumn: 'Referral code',
    findLabel: 'Find a referral code',
    renderName: (name) => <span className="font-mono text-[0.8125rem]">{name}</span>,
    first: { text: 'Everyone has a link of their own to share. The first click on one shows up here a minute later.' },
    manage: referralsPage && (
        <Button variant="outline" size="sm" className="self-start" asChild>
            <Link to={referralsPage.path}>
                <Users className="draw-line" />
                Open referrals
            </Link>
        </Button>
    ),
};

export function AnalyticsPage() {
    const navigate = useNavigate();
    const search = useSearch({ strict: false }) as { tab?: string };

    const tabs: { value: Tab; label: string; source: AnalyticsSource }[] = [
        { value: 'core', label: 'Events', source: EVENTS },
        ...(PACKAGES_ENABLED.shortlinks
            ? [{ value: 'shortlinks' as const, label: 'Shortlinks', source: SHORTLINKS }]
            : []),
        ...(PACKAGES_ENABLED.referrals ? [{ value: 'referrals' as const, label: 'Referrals', source: REFERRALS }] : []),
    ];
    // The address decides; a tab of a package that is off falls back to the events.
    const tab = tabs.find((item) => item.value === search?.tab)?.value ?? 'core';

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Analytics"
                description="What people do on the site, counted without cookies or a tracking script, and kept for three months."
            />
            <Tabs
                value={tab}
                onValueChange={(value) => navigate({ to: '/admin/growth/analytics', search: { tab: value } })}
            >
                <TabsList>
                    {tabs.map((item) => (
                        <TabsTrigger key={item.value} value={item.value}>
                            {item.label}
                        </TabsTrigger>
                    ))}
                </TabsList>
                {tabs.map((item) => (
                    <TabsContent key={item.value} value={item.value} className="mt-6">
                        <AnalyticsReport source={item.source} />
                    </TabsContent>
                ))}
            </Tabs>
        </div>
    );
}
