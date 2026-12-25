import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ pathname: '/no-such-page' }));

vi.mock('@/hooks/useAppBrand', () => ({ useAppBrand: () => ({ name: 'Test App' }) }));
vi.mock('@tanstack/react-router', () => ({
    useLocation: () => ({ pathname: at.pathname }),
    Link: ({ to, children, params: _params, ...props }: any) => (
        <a href={to} {...props}>
            {children}
        </a>
    ),
}));

import { NotFoundPage } from '../NotFoundPage';

describe('NotFoundPage', () => {
    beforeEach(() => {
        at.pathname = '/no-such-page';
    });

    it('says the page is missing and which address was asked for', () => {
        render(<NotFoundPage />);
        expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
        expect(screen.getByText('/no-such-page')).toBeInTheDocument();
        expect(document.title).toBe('Page not found | Test App');
    });

    it('renders Back home link pointing to /', () => {
        render(<NotFoundPage />);
        const homeLink = screen.getByTestId('link-back-home');
        expect(homeLink).toBeInTheDocument();
        expect(homeLink).toHaveAttribute('href', '/');
        expect(screen.getByText('Back home')).toBeInTheDocument();
    });

    // otta:begin demo
    it('renders Docs link pointing to docs', () => {
        render(<NotFoundPage />);
        const docsLink = screen.getByTestId('link-docs');
        expect(docsLink).toBeInTheDocument();
        expect(docsLink.getAttribute('href')).toMatch(/\/docs/);
        expect(screen.getByText('Open the docs')).toBeInTheDocument();
    });
    // otta:end demo

    it('leads back to the front of the area it happened in', () => {
        at.pathname = '/admin/no-such-page';
        render(<NotFoundPage />);
        expect(screen.getByRole('link', { name: 'Admin overview' })).toHaveAttribute('href', '/admin');
        expect(screen.queryByTestId('link-back-home')).toBeNull();
    });
});
