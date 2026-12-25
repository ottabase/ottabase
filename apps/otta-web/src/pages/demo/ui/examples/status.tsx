import { Status, STATUS_LANGUAGE, StatusChip, statusOf, type StatusDomain } from '@ottabase/ui';

const DOMAINS: Record<StatusDomain, string> = {
    health: 'A health check',
    cron: 'A scheduled task',
    job: 'A job in the queue',
    post: 'A post',
    fleet: 'An app on the board',
    billing: 'A subscription',
    license: 'A license',
};

export default function StatusExample() {
    return (
        <dl className="w-full divide-y">
            {(Object.keys(DOMAINS) as StatusDomain[]).map((domain) => (
                <div
                    key={domain}
                    className="grid items-center gap-x-6 gap-y-2 py-3 first:pt-0 sm:grid-cols-[9.5rem_minmax(0,1fr)]"
                >
                    <dt className="text-sm font-medium leading-[22px]">{DOMAINS[domain]}</dt>
                    <dd className="flex flex-wrap gap-2">
                        {Object.keys(STATUS_LANGUAGE[domain]).map((value) => (
                            <Status key={value} domain={domain} value={value} />
                        ))}
                    </dd>
                </div>
            ))}
            <div className="grid items-center gap-x-6 gap-y-2 pt-3 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
                <dt className="text-sm font-medium leading-[22px]">One of your own</dt>
                <dd className="flex flex-wrap items-center gap-2">
                    <StatusChip tone="amber">Proof sent</StatusChip>
                    <Status domain="cron" value="failed" label="2 failed" withIcon />
                    <StatusChip tone={statusOf('job', 'done').tone} size="lg">
                        Packed
                    </StatusChip>
                </dd>
            </div>
        </dl>
    );
}
