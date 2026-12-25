import { renderEmail } from '@ottabase/email';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ full: vi.fn(), kit: vi.fn() }));
vi.mock('@ottabase/brand-engine/persistence', () => ({
    resolveFullBrandConfig: h.full,
    resolveConfigFromFull: h.kit,
}));
vi.mock('../../../ottabase/config.loader', () => ({
    getOttabaseConfig: () => ({ appId: 'web', appName: 'The app' }),
}));
vi.mock('../../../ottabase/files', () => ({ files: { publicBase: () => 'https://f.test' } }));

import { applyEmailBrand } from '../email-brand';

const env = { OBCF_D1: {} } as unknown as CloudflareEnv;
const mail = () =>
    renderEmail({ template: 'default', variables: { header: 'Hi', body: '<p><a href="https://a.test">Go</a></p>' } })
        .html;

describe('applyEmailBrand', () => {
    beforeEach(() => {
        h.full.mockReset().mockResolvedValue({});
        h.kit.mockReset();
    });

    it("puts the kit's name, colour and email logo on a mail", async () => {
        h.kit.mockReturnValue({
            brandName: 'Bakery',
            logos: { primary: 'https://f.test/logo.svg', emailLogo: 'https://f.test/mail.png' },
            theme: { colors: { primary: '271 81% 40%' } },
        });
        await applyEmailBrand(env);
        const html = mail();
        expect(html).toContain('Bakery');
        expect(html).toContain('https://f.test/mail.png');
        expect(html).toMatch(/#6[0-9a-f]13b[0-9a-f]/i);
        expect(html).not.toContain('logo.svg');
    });

    it("falls back to the app's own name when the kit has none, or cannot be read", async () => {
        h.kit.mockReturnValue({ brandName: '', logos: {}, theme: { colors: {} } });
        await applyEmailBrand(env);
        expect(mail()).toContain('The app');
        // The resolver puts it on a kit nobody named
        expect(h.full).toHaveBeenCalledWith(expect.objectContaining({ APP_NAME: 'The app' }), expect.anything());
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        h.full.mockRejectedValue(new Error('no database'));
        await applyEmailBrand(env);
        expect(mail()).toContain('The app');
        expect(log).toHaveBeenCalledOnce();
        log.mockRestore();
    });
});
