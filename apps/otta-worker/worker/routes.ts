// ============================================================
// The app's own routes, then every package's
// ============================================================
// `/` is a server-rendered page: what is installed and where it listens. `/api/health` is
// public and cheap (a load balancer's probe). `/api/admin/*` is the operator's: the health
// report and the one-shot database init. Everything under a package's basePath is mounted
// from its manifest.
// ============================================================

import { mountPackages, runHealth } from '@ottabase/kernel';
import { Router } from '@ottabase/ottarouter';
import { createPremiumAdminRouter, mountPremiumPackages } from '@ottabase/premium/server';
import { errorResponse } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import { getOttabaseConfig } from '../ottabase/config.loader';
import { packages } from '../ottabase/packages';
import { requireOperator } from '../ottabase/packages/caller';
import { premium } from '../ottabase/premium';
import { escapeHtml, html, page } from './lib/html';
import { runInit } from './lib/init';

export const router = new Router<CloudflareEnv>();

function basePathsOf(pkg: (typeof packages.packages)[number]): string[] {
    const routes = Array.isArray(pkg.routes) ? pkg.routes : pkg.routes ? [pkg.routes] : [];
    return routes.map((route) => route.basePath);
}

/** One cell of the package table: each value as code, or nothing worth a row on a phone. */
function codeCell(label: string, values: string[]): string {
    if (!values.length) return '<td class="none">None</td>';
    return `<td data-label="${label}">${values.map((value) => `<code>${escapeHtml(value)}</code>`).join('')}</td>`;
}

/** What a premium package's license says, in the row it belongs to. */
function licenseLine(status: Awaited<ReturnType<typeof premium.statuses>>[number] | undefined): string {
    if (!status) return '';
    const plan = status.plan ? ` <span class="muted">on the ${escapeHtml(status.plan)} plan</span>` : '';
    return `<br><span class="muted">License</span> <span class="state state-${escapeHtml(status.state)}">${escapeHtml(status.state)}</span>${plan}`;
}

router.get('/', async (c) => {
    const config = getOttabaseConfig(c.env);
    // Premium packages: show what the license unlocks, so the page answers "is it on?" at a glance.
    const licenses = new Map(
        (premium.packages.length ? await premium.statuses(c.env) : []).map((status) => [status.key, status]),
    );
    const rows = packages.packages
        .map(
            (pkg) => `<tr>
    <td><b>${escapeHtml(pkg.name)}</b> <span class="muted"><code>${escapeHtml(pkg.key)}</code></span><br><span class="muted">${escapeHtml(pkg.description ?? '')}</span>${licenseLine(licenses.get(pkg.key))}</td>
    ${codeCell('Routes', basePathsOf(pkg))}
    ${codeCell('Scheduled', Object.keys(pkg.cron ?? {}))}
</tr>`,
        )
        .join('');
    const count = packages.keys().length;
    const body = `
<h1>${escapeHtml(config.appName)}</h1>
<p class="lede">${count === 1 ? 'One package is' : `${count} packages are`} installed on this worker. Each one listens on its own routes.</p>
<section aria-labelledby="packages">
    <h2 id="packages">Packages</h2>
    <table class="list">
        <thead><tr><th scope="col">Package</th><th scope="col">Routes</th><th scope="col">Scheduled</th></tr></thead>
        <tbody>${rows}</tbody>
    </table>
</section>
<section aria-labelledby="operator">
    <h2 id="operator">For its operator</h2>
    <table class="list">
        <thead><tr><th scope="col">What it does</th><th scope="col">Request</th><th scope="col">Who may ask</th></tr></thead>
        <tbody>
            <tr><td><b>Say it is alive</b></td><td><a href="/api/health"><code>GET /api/health</code></a></td><td class="muted">Anyone</td></tr>
            <tr><td><b>Check every package</b></td><td><code>GET /api/admin/health</code></td><td class="muted">Bearer <code>ADMIN_TOKEN</code></td></tr>
            <tr><td><b>Create the tables</b></td><td><code>POST /api/admin/init</code></td><td class="muted">Bearer <code>ADMIN_TOKEN</code></td></tr>
        </tbody>
    </table>
</section>`;
    return html(page({ title: config.appName, body, note: `In the ${config.environment} environment.` }));
});

router.get('/api/health', (c) => {
    const config = getOttabaseConfig(c.env);
    return jsonResponse({ ok: true, app: config.appId, environment: config.environment, packages: packages.keys() });
});

router.get('/api/admin/health', async (c) => {
    const denied = requireOperator(c.req, c.env);
    if (denied) return denied;
    const report = await runHealth(packages, c.env);
    return jsonResponse({ ...report, packages: packages.keys(), timestamp: Date.now() }, report.ok ? 200 : 503);
});

router.post('/api/admin/init', async (c) => {
    const denied = requireOperator(c.req, c.env);
    if (denied) return denied;
    if (!c.env.OBCF_D1) return errorResponse('OBCF_D1 is not bound', 503, { code: 'NOT_CONFIGURED' });
    const result = await runInit(c.env);
    // 500 when a step failed or a column the code needs is missing. A column the code no longer has is only named,
    // unless it must have a value: the table refuses new rows then, and that is a 500 too.
    return jsonResponse({ data: result }, result.success ? 200 : 500);
});

mountPackages(router, { packages });

// Premium packages: each namespace behind its own license gate, and the control plane the
// operator pastes a license into. Both are no-ops when the list holds no premium package.
mountPremiumPackages(router, premium, { packages });
router.mount('/api/premium', createPremiumAdminRouter(premium, { requireAdmin: (c) => requireOperator(c.req, c.env) }));
