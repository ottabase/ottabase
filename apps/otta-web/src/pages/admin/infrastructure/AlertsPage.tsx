/**
 * /admin/infrastructure/alerts, platform admins only: where alerts go, and every alert with where it went. The console
 * is `@ottabase/alerts/react`, which talks to `/api/alerts` through the app's one API client.
 */
import { AlertsConsole } from '@ottabase/alerts/react';
import { PageHeader } from '@ottabase/ui';

export function AlertsPage() {
    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Alerts"
                description="When something needs you, the app says so here, and in the places you choose."
            />
            <AlertsConsole />
        </div>
    );
}
