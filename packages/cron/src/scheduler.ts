/**
 * DB-driven cron scheduler (like Laravel's scheduler)
 *
 * Register task handlers and let the scheduler run them based on DB entries.
 * Run `scheduler.tick()` from a "* * * * *" cron trigger to process due tasks.
 *
 * Every run can get an invocation of its own: with `enqueue`, the tick only selects the due
 * tasks and sends one `CRON_JOB_TYPE` queue message per task, whose consumer runs it with
 * `runQueued()`. Without a queue the tick runs the due tasks inline, one after another, so they
 * share the scheduled invocation's D1, CPU and wall-time budget.
 *
 * @example
 * ```typescript
 * import { createScheduler, createTaskRepository } from "@ottabase/cron";
 * import { AuditLog } from "@ottabase/ottaorm/models";
 * import { createD1Driver } from "@ottabase/db/drizzle-d1";
 *
 * const scheduler = createScheduler<Env>()
 *   .handler("audit:prune", async ({ payload }) => {
 *     await AuditLog.pruneOlderThan(payload?.olderThanDays ?? 90, "my-app");
 *   });
 *
 * // In your worker's scheduled handler. `myTasks` passes your appId to the methods of `ScheduledTask`, which
 * // does not fit here itself: `repository()` in apps/otta-worker/worker/cron.ts is the one to copy.
 * export default {
 *   async scheduled(event, env, ctx) {
 *     if (event.cron === "* * * * *") {
 *       const driver = createD1Driver(env.OBCF_D1);
 *       const repository = createTaskRepository(myTasks, driver);
 *       await scheduler.tick(env, repository);
 *     }
 *   }
 * };
 * ```
 */

import { redactErrorForLog } from '@ottabase/utils/http-errors';
import { getNextRun } from './cron-parser';

// ============================================================
// Types
// ============================================================

/** Job type of one task run on a queue. Register a consumer under it that calls `runQueued()`. */
export const CRON_JOB_TYPE = 'cron:run';

/**
 * One task run, as a queue message body. A scheduled run carries only the id and runs if the task
 * is still due; a manual run also carries when it was requested and runs if no run started since.
 */
export interface CronJobPayload {
    taskId: string;
    /** Epoch ms. Set for a manual run (`runTask`), absent for a scheduled one (`tick`). */
    requestedAt?: number;
}

export interface SchedulerContext<E = unknown, P = unknown> {
    env: E;
    taskId: string;
    taskName: string;
    schedule: string;
    payload: P | null;
}

export type TaskHandler<E = unknown, P = unknown> = (context: SchedulerContext<E, P>) => Promise<void> | void;

export type TaskHandlerDefinitions<E, Payloads extends object> = {
    [Name in keyof Payloads]: {
        handler: TaskHandler<E, Payloads[Name]>;
        description?: string;
    };
};

export interface SchedulerOptions<E = unknown> {
    onBeforeTask?: (context: SchedulerContext<E>) => Promise<void> | void;
    onAfterTask?: (context: SchedulerContext<E>) => Promise<void> | void;
    onError?: (error: Error, context: SchedulerContext<E>) => Promise<void> | void;
    /**
     * Give each run an invocation of its own. `tick()` and `runTask()` hand their runs here: send
     * one `CRON_JOB_TYPE` message per run and resolve `true`, or resolve `false` (no queue bound)
     * to run them inline. A rejection rejects the call; due rows stay due for the next tick.
     */
    enqueue?: (env: E, runs: CronJobPayload[]) => Promise<boolean>;
    logger?: {
        info: (msg: string) => void;
        error: (msg: string) => void;
        warn: (msg: string) => void;
    };
}

export interface RegisteredHandler<E = unknown> {
    name: string;
    handler: TaskHandler<E>;
    description?: string;
}

/**
 * Record representing a scheduled task from the database.
 * All schedules are evaluated in UTC.
 */
export interface ScheduledTaskRecord {
    id: string;
    name: string;
    description?: string | null;
    schedule: string;
    taskType: string;
    task: string;
    payload?: string | null;
    isActive: boolean;
    lastRunAt?: Date | null;
    nextRunAt?: Date | null;
    lastStatus?: string | null;
    lastError?: string | null;
    runCount: number;
    failCount: number;
}

export interface TaskRepository {
    getDueTasks(): Promise<ScheduledTaskRecord[]>;
    getTask(id: string): Promise<ScheduledTaskRecord | null>;
    /**
     * Atomically acquire lock on a task. A scheduled run (`requestedAt` null) needs the task active
     * and due; a manual run needs no run to have started since `requestedAt`, so a redelivered
     * request is a no-op. Returns false when the task is not eligible or another run holds it.
     */
    acquireLock(id: string, startedAt: Date, requestedAt: Date | null): Promise<boolean>;
    /**
     * The task, when its row still says `running` for a run that started longer ago than the lock
     * timeout: that run was stopped and never reported back. Null otherwise. Optional: without it
     * the scheduler records no lost runs, and `acquireLock` has to free their rows itself.
     */
    getLostTask?(id: string, now: Date): Promise<ScheduledTaskRecord | null>;
    /** Complete only the execution that owns the exact `startedAt` fence. */
    markCompleted(id: string, startedAt: Date, nextRunAt: Date): Promise<boolean>;
    /** Fail only the execution that owns the exact `startedAt` fence. */
    markFailed(id: string, startedAt: Date, error: string, nextRunAt: Date | null): Promise<boolean>;
}

export type TaskExecutionStatus = 'completed' | 'failed' | 'locked' | 'superseded' | 'not_found' | 'queued';

export interface TaskExecutionResult {
    taskId: string;
    status: TaskExecutionStatus;
    error?: string;
}

export interface SchedulerTickResult {
    executed: number;
    failed: number;
    skipped: number;
    /** Due tasks handed to the queue, each to run in its own invocation. */
    queued: number;
}

// ============================================================
// Scheduler Class
// ============================================================

export class Scheduler<E = unknown> {
    private handlers = new Map<string, RegisteredHandler<E>>();
    private options: SchedulerOptions<E>;
    private logger: NonNullable<SchedulerOptions<E>['logger']>;

    constructor(options: SchedulerOptions<E> = {}) {
        this.options = options;
        this.logger = options.logger ?? {
            info: (msg) => console.log(`[scheduler] ${msg}`),
            error: (msg) => console.error(`[scheduler] ${msg}`),
            warn: (msg) => console.warn(`[scheduler] ${msg}`),
        };
    }

    handler<P = unknown>(name: string, handler: TaskHandler<E, P>, description?: string): this {
        this.handlers.set(name, {
            name,
            handler: handler as TaskHandler<E>,
            description,
        });
        return this;
    }

    /** Register a payload-typed handler map as one auditable application registry. */
    registerHandlers<Payloads extends object>(definitions: TaskHandlerDefinitions<E, Payloads>): this {
        for (const name of Object.keys(definitions) as Array<keyof Payloads & string>) {
            const definition = definitions[name];
            this.handler(name, definition.handler, definition.description);
        }
        return this;
    }

    getHandlers(): RegisteredHandler<E>[] {
        return Array.from(this.handlers.values());
    }

    hasHandler(name: string): boolean {
        return this.handlers.has(name);
    }

    async tick(env: E, repository: TaskRepository): Promise<SchedulerTickResult> {
        const result = { executed: 0, failed: 0, skipped: 0, queued: 0 };

        try {
            const dueTasks = await repository.getDueTasks();

            if (dueTasks.length === 0) {
                this.logger.info('No tasks due to run');
                return result;
            }

            this.logger.info(`Found ${dueTasks.length} task(s) due to run`);

            // With a queue the tick only hands the due tasks over: each runs in its own
            // invocation through `runQueued()`, behind the same lock.
            const runs = dueTasks.map((task) => ({ taskId: task.id }));
            if (this.options.enqueue && (await this.options.enqueue(env, runs))) {
                result.queued = dueTasks.length;
                this.logger.info(`Queued ${dueTasks.length} task(s), one run per message`);
                return result;
            }

            for (const task of dueTasks) {
                try {
                    const execution = await this.executeTask(task, env, repository, null);
                    if (execution.status === 'completed') result.executed++;
                    else if (execution.status === 'failed') result.failed++;
                    else result.skipped++;
                } catch (error) {
                    // A bookkeeping throw (lock/reload/markFailed hitting the DB) is this task's
                    // failure, not the tick's: count it and keep running the other due tasks.
                    result.failed++;
                    const redacted = redactErrorForLog(error, 500);
                    this.logger.error(`Task "${task.name}" bookkeeping failed: ${redacted.message}`);
                }
            }

            return result;
        } catch (error) {
            const redacted = redactErrorForLog(error, 500);
            this.logger.error(`Tick failed: ${redacted.message}`);
            throw error;
        }
    }

    private async executeTask(
        candidate: Pick<ScheduledTaskRecord, 'id' | 'name'>,
        env: E,
        repository: TaskRepository,
        requestedAt: Date | null,
    ): Promise<TaskExecutionResult> {
        let startedAt = new Date();
        // Try to acquire lock atomically
        let acquired = await repository.acquireLock(candidate.id, startedAt, requestedAt);
        if (!acquired) {
            // Refused: perhaps by a run that was stopped long ago and left the row `running`.
            const lost = await this.recordLostRun(candidate.id, startedAt, requestedAt, env, repository);
            if (lost && !lost.mayRun) return { taskId: candidate.id, status: 'failed', error: lost.error };
            if (lost) {
                startedAt = new Date();
                acquired = await repository.acquireLock(candidate.id, startedAt, lost.requestedAt);
            }
        }
        if (!acquired) {
            this.logger.info(`Task "${candidate.name}" is no longer eligible or is already running, skipping`);
            return { taskId: candidate.id, status: 'locked' };
        }

        // The due-list row can become stale before the lock is won. Reload after
        // acquisition so handler, payload, and schedule come from the locked row.
        const task = await repository.getTask(candidate.id);
        if (!task) return { taskId: candidate.id, status: 'not_found' };

        const context: SchedulerContext<E> = {
            env,
            taskId: task.id,
            taskName: task.name,
            schedule: task.schedule,
            payload: null,
        };

        try {
            if (task.taskType !== 'handler') {
                throw new Error(`Unsupported scheduled task type: ${task.taskType}`);
            }

            const registeredHandler = this.handlers.get(task.task);
            if (!registeredHandler) {
                throw new Error(`No handler registered for scheduled task: ${task.task}`);
            }

            // Payload parsing deliberately happens after the lock and inside this failure
            // boundary. A malformed/corrupt row is persisted as failed instead of stranding
            // the task in `running` forever.
            context.payload = task.payload?.trim() ? JSON.parse(task.payload) : null;

            this.logger.info(`Running task "${task.name}"`);

            if (this.options.onBeforeTask) {
                await this.options.onBeforeTask(context);
            }

            await registeredHandler.handler(context);

            if (this.options.onAfterTask) {
                await this.options.onAfterTask(context);
            }

            const nextRunAt = getNextRun(task.schedule);
            const completed = await repository.markCompleted(task.id, startedAt, nextRunAt);
            if (!completed) {
                this.logger.warn(`Task "${task.name}" finished after its run had been given up as lost`);
                return { taskId: task.id, status: 'superseded' };
            }

            this.logger.info(`Task "${task.name}" completed. Next run: ${nextRunAt.toISOString()}`);
            return { taskId: task.id, status: 'completed' };
        } catch (error) {
            const normalizedError =
                error instanceof Error ? error : new Error('Scheduled task threw a non-Error value');
            const redacted = redactErrorForLog(normalizedError, 500);
            this.logger.error(`Task "${task.name}" failed: ${redacted.message}`);

            const nextRunAt = this.nextRunAfterFailure(task.schedule);
            const failed = await repository.markFailed(task.id, startedAt, redacted.message, nextRunAt);

            await this.reportError(normalizedError, context);

            if (!failed) {
                this.logger.warn(`Task "${task.name}" failed after its run had been given up as lost`);
                return { taskId: task.id, status: 'superseded' };
            }

            return { taskId: task.id, status: 'failed', error: redacted.message };
        }
    }

    /**
     * Records a run that was stopped before it could report back (a CPU limit neither returns nor
     * throws) as failed, and tells `onError`. `markFailed` matches that run's own start, so of two
     * ticks only one records it. Null when there is no lost run, or another worker recorded it.
     *
     * `mayRun` says whether the caller still has a run to do. Not when the lost run was the very
     * one it came for: that waits for the next regular time.
     */
    private async recordLostRun(
        taskId: string,
        now: Date,
        requestedAt: Date | null,
        env: E,
        repository: TaskRepository,
    ): Promise<{ error: string; mayRun: boolean; requestedAt: Date | null } | null> {
        const task = await repository.getLostTask?.(taskId, now);
        if (!task?.lastRunAt) return null;

        const lostStart = task.lastRunAt;
        // A run started by hand before the scheduled time does not use that time up.
        const stillOwed = task.nextRunAt && task.nextRunAt > lostStart ? task.nextRunAt : null;
        // The name comes first: @ottabase/alerts tells errors apart by the start of the message.
        const error = new Error(
            `Task "${task.name}" never reported back after it started at ${lostStart.toISOString()}. ` +
                'It was probably stopped by a CPU, memory or time limit.',
        );
        const recorded = await repository.markFailed(
            task.id,
            lostStart,
            error.message,
            stillOwed ?? this.nextRunAfterFailure(task.schedule),
        );
        if (!recorded) return null;
        // Recording moved `lastRunAt` to now, so a manual run needs a fence just after that.
        const fence = new Date(Date.now() + 1);

        this.logger.error(error.message);
        let payload: unknown = null;
        try {
            payload = task.payload?.trim() ? JSON.parse(task.payload) : null;
        } catch {
            // The report matters more than a payload that cannot be read.
        }
        await this.reportError(error, {
            env,
            taskId: task.id,
            taskName: task.name,
            schedule: task.schedule,
            payload,
        });

        return {
            error: error.message,
            mayRun: requestedAt ? requestedAt > lostStart : stillOwed !== null,
            requestedAt: requestedAt && fence,
        };
    }

    /** Null when the schedule cannot be read: the model turns such a task off instead of retrying it. */
    private nextRunAfterFailure(schedule: string): Date | null {
        try {
            return getNextRun(schedule);
        } catch {
            return null;
        }
    }

    private async reportError(error: Error, context: SchedulerContext<E>): Promise<void> {
        if (!this.options.onError) return;
        try {
            await this.options.onError(error, context);
        } catch (hookError) {
            const hookLog = redactErrorForLog(hookError, 500);
            this.logger.error(`Scheduler onError hook failed: ${hookLog.message}`);
        }
    }

    /**
     * Run a stored task now, whatever its schedule or active flag, through the same lock/status
     * boundary as a scheduled tick. With a queue (`enqueue`) the run is handed over to execute in
     * its own invocation, and the result is `queued`.
     */
    async runTask(taskId: string, env: E, repository: TaskRepository): Promise<TaskExecutionResult> {
        const requestedAt = new Date();
        const task = await repository.getTask(taskId);
        if (!task) {
            return { taskId, status: 'not_found' };
        }

        const run = { taskId: task.id, requestedAt: requestedAt.getTime() };
        if (this.options.enqueue && (await this.options.enqueue(env, [run]))) {
            this.logger.info(`Queued a manual run of task "${task.name}"`);
            return { taskId: task.id, status: 'queued' };
        }

        return this.executeTask(task, env, repository, requestedAt);
    }

    /**
     * The consumer half of `enqueue`: execute one queued run in this invocation. A run that is no
     * longer eligible (done already, no longer due, or running elsewhere) comes back `locked`, so a
     * duplicate delivery is a no-op. A bookkeeping error rejects, so the queue retries the message.
     */
    async runQueued(run: CronJobPayload, env: E, repository: TaskRepository): Promise<TaskExecutionResult> {
        const requestedAt = run.requestedAt === undefined ? null : new Date(run.requestedAt);
        return this.executeTask({ id: run.taskId, name: run.taskId }, env, repository, requestedAt);
    }
}

export function createScheduler<E = unknown>(options?: SchedulerOptions<E>): Scheduler<E> {
    return new Scheduler<E>(options);
}

// ============================================================
// Repository Factory with Atomic Locking
// ============================================================

/**
 * Database driver interface (subset of @ottabase/db DbDriver)
 */
export interface DbDriver {
    executeRaw(
        sql: string,
        params?: unknown[],
    ): Promise<{
        results?: unknown[];
        success?: boolean;
        meta?: { changes?: number };
    }>;
}

interface ScheduledTaskModelInstance {
    get(key: string): unknown;
}

interface ScheduledTaskModelClass {
    due(): Promise<ScheduledTaskModelInstance[]>;
    find(id: string): Promise<ScheduledTaskModelInstance | null>;
    acquireExecutionLock(
        id: string,
        startedAt: Date,
        staleBefore: Date,
        requestedAt: Date | null,
        driver: DbDriver,
    ): Promise<boolean>;
    completeExecution(id: string, startedAt: Date, nextRunAt: Date, driver: DbDriver): Promise<boolean>;
    failExecution(
        id: string,
        startedAt: Date,
        error: string,
        nextRunAt: Date | null,
        driver: DbDriver,
    ): Promise<boolean>;
}

/**
 * When a run counts as lost. Cloudflare stops a cron or queue run after 15 minutes, so one that is
 * older than this is not working any more, however slow its job.
 */
const DEFAULT_LOCK_TIMEOUT_MS = 16 * 60 * 1000;

/**
 * Create a task repository with atomic locking
 *
 * @param Model - OttaORM ScheduledTask model class
 * @param driver - Database driver for atomic SQL operations
 * @param options.lockTimeoutMs - A run older than this counts as lost. 16 minutes by default; a
 *   lower value must stay above the longest a job of yours takes.
 */
export function createTaskRepository(
    Model: ScheduledTaskModelClass,
    driver: DbDriver,
    options: { lockTimeoutMs?: number } = {},
): TaskRepository {
    const lockTimeoutMs = options.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;

    const toRecord = (task: ScheduledTaskModelInstance): ScheduledTaskRecord => ({
        id: task.get('id') as string,
        name: task.get('name') as string,
        description: task.get('description') as string | null,
        schedule: task.get('schedule') as string,
        taskType: task.get('taskType') as string,
        task: task.get('task') as string,
        payload: task.get('payload') as string | null,
        isActive: task.get('isActive') as boolean,
        lastRunAt: task.get('lastRunAt') as Date | null,
        nextRunAt: task.get('nextRunAt') as Date | null,
        lastStatus: task.get('lastStatus') as string | null,
        lastError: task.get('lastError') as string | null,
        runCount: task.get('runCount') as number,
        failCount: task.get('failCount') as number,
    });

    return {
        async getDueTasks(): Promise<ScheduledTaskRecord[]> {
            const tasks = await Model.due();
            return tasks.map(toRecord);
        },

        async getTask(id: string): Promise<ScheduledTaskRecord | null> {
            const task = await Model.find(id);
            return task ? toRecord(task) : null;
        },

        async acquireLock(id: string, startedAt: Date, requestedAt: Date | null): Promise<boolean> {
            // No running row is old enough to be taken over here: a lost run is recorded as failed
            // first (`getLostTask`), or its job would be started again and nobody told.
            return Model.acquireExecutionLock(id, startedAt, new Date(0), requestedAt, driver);
        },

        async getLostTask(id: string, now: Date): Promise<ScheduledTaskRecord | null> {
            const task = await Model.find(id);
            if (!task) return null;
            const record = toRecord(task);
            const startedBefore = now.getTime() - lockTimeoutMs;
            return record.lastStatus === 'running' && record.lastRunAt && record.lastRunAt.getTime() < startedBefore
                ? record
                : null;
        },

        async markCompleted(id: string, startedAt: Date, nextRunAt: Date): Promise<boolean> {
            return Model.completeExecution(id, startedAt, nextRunAt, driver);
        },

        async markFailed(id: string, startedAt: Date, error: string, nextRunAt: Date | null): Promise<boolean> {
            return Model.failExecution(id, startedAt, error, nextRunAt, driver);
        },
    };
}
