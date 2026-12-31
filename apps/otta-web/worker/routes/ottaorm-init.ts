import { createD1Driver } from '@ottabase/db/drizzle-d1';
import {
    applyPackageLifecycle,
    createKvInstallStore,
    createMemoryInstallStore,
    type InstallStore,
    type LifecycleOutcome,
} from '@ottabase/kernel';
import {
    autoInit,
    getAllModelsMetadata,
    planInit,
    withMigrationLease,
    type MigrationOutcome,
    type MigrationPlan,
} from '@ottabase/ottaorm';
import { ScheduledTask } from '@ottabase/ottaorm/models';
import { LandingSite } from '@ottabase/ottalanding'; // otta:only ottalanding
import { errorResponse, redactErrorForLog } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { getAllSchemas } from '../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../ottabase/migrations';
import { packages } from '../../ottabase/packages';
import { checkMigrationAuth, initDbConnection } from '../lib/db-utils';
import { ensurePackageSchedules } from '../lib/package-schedules';
import { enforceBruteForceThrottle } from '../lib/rate-limiting';
import { getClientIpAddress } from '../lib/utils';
import { ensureAppBrandDefaults } from '../lib/user-provisioning';

export interface OttaormInitContext {
    request: Request;
    env: CloudflareEnv;
}

export function handleModelsMetadata(): Response {
    const metadataMap = getAllModelsMetadata();
    const models = Array.from(metadataMap.entries()).map(([entityName, entry]) => ({
        entityName,
        modelName: entry.metadata.modelName,
        packageName: entry.metadata.packageName,
        packageType: entry.metadata.packageType,
        tableName: entry.metadata.tableName,
        displayName: entry.model.displayName,
        displayNamePlural: entry.model.displayNamePlural,
    }));
    return jsonResponse({
        models,
        total: models.length,
    });
}

/** A package whose `onInstall` or `onUpgrade` has not run here yet. */
export interface PendingPackage {
    key: string;
    name: string;
    transition: 'install' | 'upgrade';
    from: string | null;
    to: string;
}

/** The answer to `{ dryRun: true }`: what a run would do now. Nothing was done to find out. */
export interface MigrationPreview {
    dryRun: true;
    plan: MigrationPlan;
    /** What a run seeds beside the schema: tasks the packages bring, and packages new here or at a new version. */
    pending: { tasks: string[]; packages: PendingPackage[] };
    /** Whether this run may drop what the code no longer has, and whether the server says so whatever is asked. */
    destructive: { allowed: boolean; always: boolean };
    timestamp: number;
}

/** Scheduled tasks a package brings that this app has no row for: what `ensurePackageSchedules` would add. */
async function pendingTasks(appId: string, plan: MigrationPlan): Promise<string[]> {
    const names = Object.entries(packages.cron()).flatMap(([name, job]) => (job.schedule ? [name] : []));
    const fresh = plan.createTables.some(({ table }) => table === 'scheduled_tasks');
    // The columns its rows are found by: without one, the table has none for this app
    const isKey = (table: string, column: string) => table === 'scheduled_tasks' && ['app_id', 'name'].includes(column);
    const unkeyed = [...plan.addColumns, ...plan.blockedColumns].some(({ table, column }) => isKey(table, column));
    if (names.length === 0 || fresh || unkeyed) return names;
    // Under its old name they cannot be asked for, and they are there
    if (plan.renameColumns.some(({ table, to }) => isKey(table, to))) return [];
    // Only what is asked for: another column may still have its old name
    const here = await ScheduledTask.where({ appId, name: { $in: names } }, { select: ['name'] });
    const known = new Set(here.map((task) => String(task.get('name'))));
    return names.filter((name) => !known.has(name));
}

/** Packages `applyPackageLifecycle` would install or upgrade. Premium ones follow their license, not this route. */
async function pendingPackages(store: InstallStore): Promise<PendingPackage[]> {
    const looked = await Promise.all(
        packages.packages
            .filter((pkg) => !pkg.premium)
            .map(async ({ key, name, version }): Promise<PendingPackage | null> => {
                const record = await store.get(key);
                if (record?.version === version) return null;
                const from = record?.version ?? null;
                return { key, name, transition: record ? 'upgrade' : 'install', from, to: version };
            }),
    );
    return looked.filter((entry) => entry !== null);
}

/** What a run changed, by kind, each thing by its name. Empty when there was nothing to do. */
function changesOf(
    details: MigrationOutcome,
    tasks: string[],
    lifecycle: LifecycleOutcome[],
): Record<string, string[]> {
    const kinds: [string, string[]][] = [
        ['tables created', details.tablesCreated],
        ['columns renamed', details.columnsRenamed],
        ['columns added', details.columnsAdded],
        ['columns dropped', details.columnsDropped],
        // A new table brings its own: only an index on a table that was there is a change to tell
        [
            'indexes created',
            details.indexesCreated.filter((index) => !details.tablesCreated.includes(index.split('.')[0])),
        ],
        ['migrations run', details.customMigrationsRun],
        ['tasks scheduled', tasks],
        ['packages set up', lifecycle.flatMap(({ key, transition }) => (transition === 'none' ? [] : [key]))],
    ];
    return Object.fromEntries(kinds.filter(([, names]) => names.length > 0));
}

/**
 * `/api/ottaorm/init`: make the database match the code, or with `{ "dryRun": true }` say what that would take. Both ask
 * for the same secret. Two runs of the same moment go one after the other, and the second finds nothing left to do.
 */
export async function handleOttaormInit(context: OttaormInitContext): Promise<Response> {
    const { env, request } = context;
    if (!env.OBCF_D1) {
        return errorResponse('D1 database not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    // Clone request BEFORE any body reads so we can read it twice
    const requestForAuth = request.clone();
    const requestForOptions = request.clone();

    const isAuthorized = await checkMigrationAuth(requestForAuth, env);
    if (!isAuthorized) {
        // Failed attempts only: guessing MIGRATION_SECRET is throttled, the right secret never is.
        const limited = await enforceBruteForceThrottle(
            request,
            env,
            `ottaorm:init:${getClientIpAddress(request)}`,
            'migration secret check',
        );
        if (limited) return limited;
        return errorResponse('Unauthorized - MIGRATION_SECRET required in production', 401, {
            code: 'UNAUTHORIZED',
        });
    }

    // Parse request body for options (using the second clone)
    let allowDestructiveFromBody = false;
    let dryRun = false;
    try {
        const body = (await requestForOptions.json()) as { allowDestructive?: boolean; dryRun?: boolean };
        allowDestructiveFromBody = body.allowDestructive === true;
        dryRun = body.dryRun === true;
    } catch {
        // Body parsing failed or no body - ignore
    }

    const driver = createD1Driver(env.OBCF_D1);
    const allSchemas = getAllSchemas();

    // Allow destructive migrations when:
    // 1. Explicitly enabled via env var MIGRATION_ALLOW_DESTRUCTIVE=true/1
    // 2. Or passed in request body as allowDestructive: true (for UI checkbox)
    const alwaysDestructive = ['1', 'true'].includes(env.MIGRATION_ALLOW_DESTRUCTIVE?.trim().toLowerCase() ?? '');
    const allowDestructive = allowDestructiveFromBody || alwaysDestructive;

    const ottabaseConfig = getOttabaseConfig(env);

    const config = {
        driver,
        schema: allSchemas,
        customMigrations: buildAppMigrations(),
        allowDestructive,
        // Indexes a package's migration dropped on purpose (org-mode blog slugs); autoInit's
        // ensure step would otherwise re-create them on every run.
        suppressIndexes: packages.suppressIndexes(),
        renameMap: packages.renameMap(),
    };
    const store = env.OBCF_KV
        ? createKvInstallStore(env.OBCF_KV, `${ottabaseConfig.storage.prefix}:packages:`)
        : createMemoryInstallStore();

    if (dryRun) {
        initDbConnection(env);
        const plan = await planInit(config);
        const [tasks, waiting] = await Promise.all([
            pendingTasks(ottabaseConfig.appId, plan),
            // Without KV every isolate would call every package new
            env.OBCF_KV ? pendingPackages(store) : [],
        ]);
        return jsonResponse({
            dryRun: true,
            plan,
            pending: { tasks, packages: waiting },
            destructive: { allowed: allowDestructive, always: alwaysDestructive },
            timestamp: Date.now(),
        } satisfies MigrationPreview);
    }

    const run = await withMigrationLease(driver, async () => {
        const result = await autoInit({ ...config, verbose: true });
        const { failures } = result.details;
        // By `failures`, not `success`: a column that could not be added is said in the answer (`success: false`, and
        // `message` names it), and what comes after the schema still runs
        if (failures.length > 0) return { ...result, failures, changes: changesOf(result.details, [], []) };

        const seed = async () => {
            initDbConnection(env);
            // Default brand kit + route mappings for the current app (brand kits are always app-scoped)
            await ensureAppBrandDefaults(ottabaseConfig.appId);
            // Every package's scheduled housekeeping (audit retention, …), once per app
            const seededTasks = await ensurePackageSchedules(packages, ottabaseConfig.appId);
            // onInstall / onUpgrade for packages seen for the first time or at a new version
            const lifecycle = await applyPackageLifecycle({ registry: packages, env, store });
            // otta:begin ottalanding
            // Starter landing site, so the public site has content the moment the tables exist
            if (packages.has('ottalanding')) await LandingSite.ensureForApp(ottabaseConfig.appId);
            // otta:end ottalanding
            return {
                ...result,
                failures,
                packages: { seededTasks, lifecycle },
                changes: changesOf(result.details, seededTasks, env.OBCF_KV ? lifecycle : []),
            };
        };
        try {
            return await seed();
        } catch (error) {
            // A missing column, or a kept one that must have a value, may be why. `result` names it: answer with that
            if (result.details.errors.length === 0) throw error;
            console.error(JSON.stringify({ event: 'init_seeds_not_finished', error: redactErrorForLog(error) }));
            failures.push('What follows the tables did not finish. What `errors` says may be why');
            return { ...result, success: false, failures, changes: changesOf(result.details, [], []) };
        }
    });

    if (!run.ran) {
        return errorResponse('Someone else is running the migrations right now', 409, {
            code: 'MIGRATION_RUNNING',
            hint: 'Nothing was done. Look again in a moment: there may be nothing left to do.',
        });
    }
    return jsonResponse(run.value);
}
