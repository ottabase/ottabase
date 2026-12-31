import { execSync } from 'child_process';
import fs from 'fs';
import readline from 'readline';
import { escapeRegExp, resolveCfApp, type CfResourceKind } from './cf-app';

const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const BOLD = '\x1b[1m';
const NC = '\x1b[0m';

function log(msg: string, color: string = NC) {
    console.log(`${color}${msg}${NC}`);
}

function prompt(question: string): Promise<string> {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => {
        rl.question(question, (answer) => {
            rl.close();
            resolve(answer.trim());
        });
    });
}

function runCommand(command: string): string {
    try {
        return execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch (error) {
        return '';
    }
}

async function main() {
    const force = process.argv.includes('--force');

    log('', NC);
    log(`${BOLD}cf:validate - Cloudflare Configuration Check${NC}`);
    log('', NC);

    // Resolve the app + its resource names from wrangler.jsonc (single source of truth).
    const { appName, packageName, wranglerCmd, wranglerPath, resources } = resolveCfApp();

    log(`App: ${appName} (${packageName})`, NC);
    log('This will verify:', YELLOW);
    log('  • Cloudflare authentication');
    log('  • wrangler.jsonc (no placeholders)');
    log('  • The D1, KV, R2 and Queue resources it declares exist');
    log('', NC);

    if (!force) {
        const answer = await prompt(`${BOLD}Type YES to continue: ${NC}`);
        if (answer !== 'YES') {
            log('Aborted.', YELLOW);
            process.exit(0);
        }
        log('', NC);
    } else {
        log('Force mode enabled: skipping confirmation prompt.', YELLOW);
        log('', NC);
    }

    log('Validating Cloudflare Setup...', GREEN);
    log('', NC);

    let hasErrors = false;
    let hasWarnings = false;

    if (!fs.existsSync(wranglerPath)) {
        log(`Error: ${wranglerPath} not found.`, RED);
        process.exit(1);
    }

    const wranglerContent = fs.readFileSync(wranglerPath, 'utf8');

    // Check wrangler login
    log('Checking Cloudflare authentication...', YELLOW);
    const whoamiResult = runCommand(`${wranglerCmd} whoami`);
    if (!whoamiResult || whoamiResult.includes('not authenticated')) {
        log('✗ Not logged in to Cloudflare. Run: pnpm cf:login', RED);
        hasErrors = true;
    } else {
        log(`✓ Authenticated as: ${whoamiResult.split('\n')[0]}`, GREEN);
    }

    // Check for top-level placeholders (expected in the template; local dev uses simulators)
    log('', NC);
    log('Checking wrangler.jsonc configuration...', YELLOW);
    const hasPlaceholderD1 = wranglerContent.includes('YOUR_D1_DATABASE_ID');
    const hasPlaceholderKV = wranglerContent.includes('YOUR_KV_NAMESPACE_ID');
    const hasPlaceholderKVPreview = wranglerContent.includes('YOUR_KV_PREVIEW_ID');

    if (hasPlaceholderD1 || hasPlaceholderKV || hasPlaceholderKVPreview) {
        log(
            '⚠ wrangler.jsonc top-level contains YOUR_* placeholders (expected for template; local dev uses simulators)',
            YELLOW,
        );
        hasWarnings = true;
    } else {
        log('✓ wrangler.jsonc is configured', GREEN);
    }

    // Verify resources (names come from wrangler.jsonc)
    log('', NC);
    log('Checking Cloudflare resources...', YELLOW);
    const kinds: Record<CfResourceKind, { label: string; list: string }> = {
        d1: { label: 'D1 Database', list: 'd1 list --json' },
        kv: { label: 'KV namespace', list: 'kv namespace list' },
        r2: { label: 'R2 Bucket', list: 'r2 bucket list' },
        queue: { label: 'Queue', list: 'queues list' },
    };
    const lists = new Map<CfResourceKind, string>();
    if (resources.length === 0) {
        log('✓ Nothing to look for: wrangler.jsonc declares no D1, KV, R2 or Queue, or has their ids', GREEN);
    }
    for (const { kind, name, binding, preview } of resources) {
        const { label, list } = kinds[kind];
        const found = lists.get(kind) ?? runCommand(`${wranglerCmd} ${list}`);
        lists.set(kind, found);
        const what = `${label}${preview ? ' (preview copy)' : ''}: ${name}${binding ? ` (${binding})` : ''}`;
        // The whole name, so that "files" is not found in "files-preview"
        if (new RegExp(`(?<![\\w-])${escapeRegExp(name)}(?![\\w-])`).test(found)) {
            log(`✓ ${what}`, GREEN);
        } else if (preview) {
            log(`⚠ ${what} not found (for PR previews and wrangler dev --remote)`, YELLOW);
            hasWarnings = true;
        } else {
            log(`✗ ${what} not found`, RED);
            hasErrors = true;
        }
    }

    // Summary
    log('', NC);
    if (hasErrors) {
        log('Validation FAILED - Some resources are missing. Run: pnpm cf:setup', RED);
        process.exit(1);
    } else if (hasWarnings) {
        log('Validation PASSED with warnings', YELLOW);
        process.exit(0);
    } else {
        log('Validation PASSED - All resources configured!', GREEN);
        process.exit(0);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
