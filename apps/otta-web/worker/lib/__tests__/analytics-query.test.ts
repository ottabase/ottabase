// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AnalyticsQueryError } from '@ottabase/analytics/query';
import { analyticsDataset, analyticsErrorResponse, analyticsRowLimit } from '../analytics-query';

const wrangler = readFileSync(new URL('../../../wrangler.jsonc', import.meta.url), 'utf8');

/** The settings used without a named environment, and then those of each one under `"env"`. */
const [defaults, named] = wrangler.split(/^ {4}"env": \{$/m);
const environments = named.split(/^ {8}"[\w-]+": \{$/m).slice(1);
const datasets = (text: string) => [...text.matchAll(/"dataset": "([\w-]+)"/g)].map((match) => match[1]);

describe('analytics datasets', () => {
    it('are read where wrangler.jsonc says they are written, in every environment', () => {
        const names = ['core_events', 'shortlink_clicks', 'referral_clicks'] as const;
        const asked = (environment: string) =>
            names.map((name) => analyticsDataset({ ENVIRONMENT: environment } as never, name));
        const checked: string[] = [];
        for (const text of environments) {
            const written = datasets(text);
            const environment = text.match(/"ENVIRONMENT": "([\w-]+)"/)![1];
            expect(written.sort()).toEqual(asked(environment).sort());
            checked.push(environment);
        }
        expect(checked).toEqual(expect.arrayContaining(['production', 'staging', 'preview']));
        expect(datasets(defaults).sort()).toEqual(asked('development').sort());
    });

    it('take a day more than ninety, and answer a bad filter with 400', async () => {
        expect(analyticsRowLimit('day')).toBeGreaterThan(91);
        const refused = analyticsErrorResponse(new AnalyticsQueryError('No', 400, 'why'));
        expect(refused.status).toBe(400);
        expect(analyticsErrorResponse(new AnalyticsQueryError('No', 500, 'why')).status).toBe(502);
        expect(() => analyticsErrorResponse(new Error('other'))).toThrow('other');
    });
});
