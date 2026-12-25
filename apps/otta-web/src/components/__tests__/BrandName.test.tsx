// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ config: null as unknown }));
vi.mock('@ottabase/brand-engine-react', () => ({ useBrand: () => ({ config: h.config }) }));
vi.mock('@/ottabase/config', () => ({ APP_META: { appName: 'The app' } }));

import { BrandName } from '../BrandName';

afterEach(cleanup);

describe('BrandName', () => {
    it("shows the app's own mark and name until a kit says otherwise", () => {
        h.config = { brandName: 'My App', logos: {} };
        render(<BrandName />);
        expect(screen.getByText('The app')).toBeTruthy();
        expect(document.querySelector('img')).toBeNull();
    });

    it('puts the icon beside the brand name', () => {
        h.config = { brandName: 'Bakery', logos: { icon: '/i.png' } };
        render(<BrandName />);
        expect(screen.getByText('Bakery')).toBeTruthy();
        expect(document.querySelector('img')!.getAttribute('src')).toBe('/i.png');
    });

    it('lets a logo take the place of both, one drawing per scheme, each with the name', () => {
        h.config = { brandName: 'Bakery', logos: { primary: '/l.svg', dark: '/d.svg', icon: '/i.png' } };
        render(<BrandName />);
        const logos = screen.getAllByAltText('Bakery');
        expect(logos.map((logo) => logo.getAttribute('src'))).toEqual(['/l.svg', '/d.svg']);
        expect(logos[0].className).toContain('dark:hidden');
        expect(screen.queryByText('Bakery')).toBeNull();
    });
});
