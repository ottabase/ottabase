/**
 * /admin/growth/webhooks: signed messages to a tenant's own systems. The panel is `@ottabase/webhooks/react`, which
 * goes through the app's API client, so the endpoints listed are those of the organization the request is scoped to.
 */
import { PageHeader } from '@ottabase/ui';
import { WebhooksSettings } from '@ottabase/webhooks/react';

export function WebhooksPage() {
    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Webhooks"
                description="When something happens in the app, tell your own systems, in a message they can trust."
            />
            <WebhooksSettings />
        </div>
    );
}
