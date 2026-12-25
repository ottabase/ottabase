/**
 * /admin/infrastructure/vault: backups to a private R2 bucket, restore, the nightly run and tenant export. The panel is
 * `@ottabase/vault/react`.
 */
import { PageHeader } from '@ottabase/ui';
import { VaultSettings } from '@ottabase/vault/react';
import { Link } from '@tanstack/react-router';

export function VaultPage() {
    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Vault"
                description="A copy of your database you can go back to, in a bucket of your own."
            />
            <VaultSettings
                tasksLink={
                    <Link to="/admin/infrastructure/cron" className="link-line font-medium text-foreground">
                        Scheduled tasks
                    </Link>
                }
            />
        </div>
    );
}
