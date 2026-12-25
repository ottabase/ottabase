import type { DeploymentVersion, ReadinessReport } from '@ottabase/kernel';
import { useApiQuery } from '@ottabase/ottaorm/client';

export interface ReadinessResponse extends ReadinessReport {
    app: {
        appId: string;
        environment: string;
        version: DeploymentVersion | null;
        packages: Array<{ key: string; name: string; version: string; premium: boolean }>;
        premiumInstalled: boolean;
    };
    timestamp: number;
}

/** Whether every setting, binding and probe this deployment reads is in place. Platform admins only. */
export function useReadiness(enabled = true) {
    return useApiQuery<ReadinessResponse>({
        queryKey: ['admin', 'system', 'readiness'],
        endpoint: '/api/admin/system/readiness',
        queryOptions: { enabled, staleTime: 30_000, meta: { errorPresentation: 'inline' } },
    });
}

/** What is wrong, by name, once each: several packages can require the same key (AUTH_SECRET). */
export function readinessProblems(report: Pick<ReadinessReport, 'settings' | 'checks'>) {
    return {
        missing: [...new Set(report.settings.filter((s) => s.required && !s.set).map((s) => s.key))],
        failing: [...new Set(report.checks.filter((c) => !c.ok).map((c) => c.name))],
    };
}
