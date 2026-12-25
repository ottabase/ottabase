import { AuditLog } from '@ottabase/ottaorm/models';
import { redactErrorForLog } from '@ottabase/utils/http-errors';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { getClientIpAddress } from './utils';

export type AuditEntry = Omit<Parameters<typeof AuditLog.log>[0], 'appId' | 'ipAddress' | 'userAgent'>;

/**
 * Write one audit row, best-effort: a row that cannot be written is logged and dropped, never a failed request.
 * `request` gives the address and the browser; without it the row has neither.
 */
export async function recordAudit(env: CloudflareEnv, request: Request | undefined, entry: AuditEntry): Promise<void> {
    if (!env.OBCF_D1) return;
    try {
        await AuditLog.log({
            ...entry,
            appId: getOttabaseConfig(env).appId,
            ipAddress: request && getClientIpAddress(request),
            userAgent: request?.headers.get('user-agent')?.slice(0, 200),
        });
    } catch (error) {
        console.error(
            JSON.stringify({ event: 'audit_write_failed', action: entry.action, error: redactErrorForLog(error) }),
        );
    }
}
