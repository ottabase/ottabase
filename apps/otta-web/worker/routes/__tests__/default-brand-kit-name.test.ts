// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The default brand kit an app gets on first run is named after the app, as ottabase.config.ts names it.
// `otta new web my-app` writes `appName: 'My App'` into that file; this test gives the app's config module that
// name (the only stand-in) and drives the Worker's own fetch handler over SQLite: POST /api/ottaorm/init (what
// Admin > Migrations and the docs call), POST /__bootstrap__/api/seed (the wizard's seed step), then
// GET /api/brand?path=/ (what the SPA reads). Each scenario gets its own database: the kit is first-wins.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { BrandKit } from '@ottabase/brand-engine/persistence';
import { autoInit } from '@ottabase/ottaorm';
import { describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

vi.mock('../../../ottabase/ottabase.config', async (importOriginal) => {
    const real = ((await importOriginal()) as { default: any }).default;
    return { default: { ...real, appId: 'my-app', appName: 'My App' } };
});

const ORIGIN = 'https://my-app.test';
const MIGRATION_SECRET = 'a-migration-secret-for-the-test';
const BOOTSTRAP_SECRET = 'a-bootstrap-secret-for-the-test';

function freshEnv(): CloudflareEnv {
    return {
        OBCF_D1: sqliteD1(),
        OBCF_KV: memoryKv(),
        // 'test' makes the platform READY without the wizard; the routes' own secrets still gate them.
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        MIGRATION_SECRET,
        BOOTSTRAP_OWNER_SECRET: BOOTSTRAP_SECRET,
    } as unknown as CloudflareEnv;
}

async function call(env: CloudflareEnv, path: string, init: RequestInit = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const response = await workerHandler.fetch!(new Request(`${ORIGIN}${path}`, init), env, ctx);
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, body };
}

/** Every `brandName` value anywhere in a JSON body. */
function brandNames(body: unknown): string[] {
    const found: string[] = [];
    const walk = (value: unknown) => {
        if (!value || typeof value !== 'object') return;
        for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
            if (key === 'brandName' && typeof inner === 'string') found.push(inner);
            else walk(inner);
        }
    };
    walk(body);
    return found;
}

async function kitBrandName(): Promise<unknown> {
    const kit = (await BrandKit.first({ appId: 'my-app', isDefault: true })) as BrandKit | null;
    return kit?.get('brandName');
}

describe("the default brand kit takes the app's name from ottabase.config.ts", () => {
    it('POST /api/ottaorm/init seeds the kit as "My App", and /api/brand serves it', async () => {
        const env = freshEnv();
        const init = await call(env, '/api/ottaorm/init', {
            method: 'POST',
            headers: { authorization: `Bearer ${MIGRATION_SECRET}`, 'content-type': 'application/json' },
            body: '{}',
        });
        expect(init.status).toBe(200);
        // Soft, so the served brand below is checked too: that is what a visitor sees.
        expect.soft(await kitBrandName()).toBe('My App');

        const brand = await call(env, '/api/brand?path=/');
        expect(brand.status).toBe(200);
        expect(brandNames(brand.body)).toContain('My App');
        expect(brandNames(brand.body)).not.toContain('Ottabase');
    });

    it('POST /__bootstrap__/api/seed (the wizard) seeds the kit as "My App"', async () => {
        const env = freshEnv();
        // The wizard's init step creates the tables first; seed then writes the defaults.
        const result = await autoInit({
            driver: createD1Driver(env.OBCF_D1),
            schema: getAllSchemas(),
            customMigrations: buildAppMigrations(),
            suppressIndexes: packages.suppressIndexes(),
            verbose: false,
        });
        expect(result.details.errors).toEqual([]);

        const seed = await call(env, '/__bootstrap__/api/seed', {
            method: 'POST',
            headers: { 'X-Bootstrap-Secret': BOOTSTRAP_SECRET },
        });
        expect(seed.status).toBe(200);
        expect(await kitBrandName()).toBe('My App');
    });
});
