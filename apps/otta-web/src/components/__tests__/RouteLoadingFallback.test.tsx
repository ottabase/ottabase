import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/ottabase/config', () => ({ APP_META: { appName: 'Ottabase' } }));

import { RouteLoadingFallback } from '../RouteLoadingFallback';

describe('RouteLoadingFallback', () => {
    it('renders container with route-loading-fallback testid', () => {
        render(<RouteLoadingFallback />);
        expect(screen.getByTestId('route-loading-fallback')).toBeInTheDocument();
    });

    it('draws the mark, hidden from assistive technology', () => {
        render(<RouteLoadingFallback />);
        expect(screen.getByRole('status').firstElementChild).toHaveAttribute('aria-hidden', 'true');
    });

    it('says it is loading', () => {
        render(<RouteLoadingFallback />);
        expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument();
    });
});
