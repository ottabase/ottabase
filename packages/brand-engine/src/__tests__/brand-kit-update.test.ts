// PUT /api/brand/kits/:id: what a change of preset does to the tokens the kit already has.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../handlers/warm-cache', () => ({ warmBrandCache: vi.fn(async () => undefined) }));
vi.mock('../handlers/audit-helper', () => ({ logBrandAudit: vi.fn(async () => undefined) }));

import { handleUpdateBrandKit } from '../handlers/brand-kit-api';
import { BrandKit } from '../persistence/BrandKit.model';
import { PRESET_MAP } from '../presets';

const ENV = { OBCF_D1: {} as never, OBCF_KV: {} as never };
const cursors = { default: 'url(/hand.svg), auto' };
const stored = {
    color: { light: { ...PRESET_MAP.verdant.colors.light, primary: '1 2% 3%' }, dark: PRESET_MAP.verdant.colors.dark },
    radius: '3px',
    cursors,
};

/** Send a change to a Verdant kit with a colour, corners and cursors of its own; what it holds afterwards. */
async function put(body: Record<string, unknown>) {
    const data: Record<string, unknown> = {
        id: 'kit-1',
        appId: 'app',
        themePresetId: 'verdant',
        tokensJson: JSON.stringify(stored),
    };
    vi.spyOn(BrandKit, 'find').mockResolvedValue({
        get: (key: string) => data[key] ?? null,
        set: (key: string, value: unknown) => void (data[key] = value),
        save: async () => undefined,
    } as never);
    const request = new Request('https://app.test/api/brand/kits/kit-1', { method: 'PUT', body: JSON.stringify(body) });
    expect((await handleUpdateBrandKit(request, ENV, 'kit-1', 'app')).status).toBe(200);
    return { preset: data.themePresetId, tokens: JSON.parse(data.tokensJson as string) };
}

describe('a new preset on a stored kit', () => {
    beforeEach(() => vi.restoreAllMocks());

    it('is the look from then on: only cursors of the kit stay, as in the studio', async () => {
        const { preset, tokens } = await put({ themePresetId: 'rose' });
        expect(preset).toBe('rose');
        expect(tokens.color).toEqual({ light: PRESET_MAP.rose.colors.light, dark: PRESET_MAP.rose.colors.dark });
        expect(tokens.radius).toEqual((PRESET_MAP.rose as { radius?: unknown }).radius);
        expect(tokens.cursors).toEqual(cursors);
    });

    it('lies under the values sent with it', async () => {
        const { tokens } = await put({
            themePresetId: 'rose',
            tokensJson: { color: { light: { primary: '9 9% 9%' } } },
        });
        expect(tokens.color.light).toEqual({ ...PRESET_MAP.rose.colors.light, primary: '9 9% 9%' });
    });

    it.each([
        ['the preset it has', 'verdant'],
        ['no preset', null],
        ['a preset nobody knows', 'nope'],
    ])('changes nothing when it is %s', async (_, themePresetId) => {
        const { tokens } = await put({ themePresetId });
        expect(tokens.color.light.primary).toBe('1 2% 3%');
        expect(tokens.radius).toBe('3px');
    });
});
