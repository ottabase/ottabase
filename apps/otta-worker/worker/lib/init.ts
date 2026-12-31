import { redactErrorForLog } from '@ottabase/utils/http-errors';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { packages } from '../../ottabase/registry';
import { initDatabase } from './db-utils';
import { ensurePackageSchedules } from './package-schedules';

/**
 * What `POST /api/admin/init` and `POST /api/fleet/init` do: create or update the tables, then seed the packages'
 * schedules. A missing column, or a kept one that must have a value, can stop the second part. The result still comes
 * back then, because it names the column.
 */
export async function runInit(env: CloudflareEnv) {
    const result = await initDatabase(env);
    let seededSchedules: string[] = [];
    try {
        seededSchedules = await ensurePackageSchedules(packages, getOttabaseConfig(env).appId);
    } catch (error) {
        if (result.details.errors.length === 0) throw error;
        result.success = false;
        result.details.failures.push('The schedules were not seeded. What `errors` says may be why');
        console.error(JSON.stringify({ event: 'init_schedules_not_seeded', error: redactErrorForLog(error) }));
    }
    return { ...result, seededSchedules };
}
