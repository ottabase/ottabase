import { fireEvent, render, screen, within } from '@testing-library/react';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';

vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, ...props }: { to: string } & ComponentProps<'a'>) => <a href={to} {...props} />,
}));

import { HomePage } from '../HomePage';

describe('HomePage', () => {
    it('says what it is and where to start', () => {
        render(<HomePage />);
        // The hero is plain HTML and SVG: complete with no layout and no animation (jsdom has neither).
        expect(
            screen.getByRole('heading', {
                level: 1,
                name: /ship your thing\..*not the thing before the thing\..*or the thing after it\./i,
            }),
        ).toBeTruthy();
        expect(screen.getByRole('link', { name: /start building/i })).toBeTruthy();
        expect(screen.getByRole('link', { name: /explore live demos/i })).toBeTruthy();
        const commands = [...document.querySelectorAll('code')].map((code) => code.textContent);
        expect(commands).toContain('pnpm dev');
    });

    it('runs the small app the class describes', () => {
        render(<HomePage />);
        expect(screen.getByText('Isaac Newton')).toBeTruthy();
        expect(screen.queryByText('Jane Austen')).toBeNull();

        // The same list, signed in somewhere else
        fireEvent.click(screen.getByRole('radio', { name: 'Monsoon Books' }));
        expect(screen.queryByText('Isaac Newton')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: "Ship Jane Austen's order" }));
        expect(screen.queryByRole('button', { name: "Ship Jane Austen's order" })).toBeNull();

        fireEvent.change(screen.getByLabelText('Customer'), { target: { value: 'Hypatia' } });
        fireEvent.change(screen.getByLabelText('Total'), { target: { value: '12' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add order' }));
        expect(screen.getByText('Hypatia')).toBeTruthy();
    });

    it('follows one order from the sign-in to the record, by press and by key', () => {
        render(<HomePage />);
        const moments = within(screen.getByRole('tablist', { name: /one order/i }));
        const panel = () => screen.getByRole('tabpanel');
        expect(moments.getAllByRole('tab')).toHaveLength(5);
        expect(panel()).toHaveTextContent('Isaac signs in.');

        // A keyboard or a screen reader clicks without a pointer
        fireEvent.click(moments.getByRole('tab', { name: 'Receipt' }), { detail: 0 });
        expect(panel()).toHaveTextContent('A receipt goes out.');
        expect(panel()).toHaveAccessibleName('Receipt');

        fireEvent.keyDown(moments.getByRole('tab', { name: 'Receipt' }), { key: 'End' });
        const last = moments.getByRole('tab', { name: 'Record' });
        expect(last).toHaveFocus();
        expect(last).toHaveAttribute('aria-selected', 'true');
        expect(moments.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toEqual([last]);
        expect(within(panel()).getByRole('link', { name: /audit log/i })).toHaveAttribute(
            'href',
            '/docs/packages/audit',
        );
    });

    it('steps through the order with two buttons, and starts again at the end', () => {
        render(<HomePage />);
        const panel = () => screen.getByRole('tabpanel');
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(panel()).toHaveAccessibleName('Sign in');
        for (const next of ['Order', 'Receipt', 'Sales', 'Record']) {
            fireEvent.click(screen.getByRole('button', { name: `On to ${next}` }));
            expect(panel()).toHaveAccessibleName(next);
        }
        expect(panel()).toHaveTextContent('5 of 5');
        fireEvent.click(screen.getByRole('button', { name: 'Back to Sales' }));
        expect(panel()).toHaveAccessibleName('Sales');
        fireEvent.click(screen.getByRole('button', { name: 'On to Record' }));
        fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
        expect(panel()).toHaveAccessibleName('Sign in');
    });

    it('marks what only looks like a finished app as a sample', () => {
        render(<HomePage />);
        expect(screen.getAllByText('Sample implementation')).toHaveLength(2);
    });

    it('says which rows the policy keeps back', () => {
        const { container } = render(<HomePage />);
        expect(container.textContent).toContain('Monsoon Books only. Never leaves the database.');
        fireEvent.click(screen.getByRole('radio', { name: 'Monsoon Books' }));
        expect(container.textContent).toContain('Muffin Bakery only. Never leaves the database.');
    });

    it('draws the package map from the repo itself', () => {
        const { container } = render(<HomePage />);
        const names = readdirSync(resolve(__dirname, '../../../../../../packages')).filter((dir) =>
            existsSync(resolve(__dirname, '../../../../../../packages', dir, 'package.json')),
        );
        const packages = screen.getByRole('radiogroup', { name: 'Packages' });
        expect(within(packages).getAllByRole('radio')).toHaveLength(names.length);

        // One tab stop, arrows inside it
        const blog = within(packages).getByRole('radio', { name: 'ottablog' });
        expect(blog).toHaveAttribute('tabindex', '0');
        fireEvent.keyDown(blog, { key: 'ArrowRight' });
        expect(within(packages).getByRole('radio', { name: 'ottadate' })).toHaveAttribute('aria-checked', 'true');
        expect(container.textContent).toContain('@ottabase/ottadate');
    });

    it('reads out the stop in hand and repaints the page', () => {
        const { container } = render(<HomePage />);
        fireEvent.click(screen.getByRole('button', { name: 'Queues' }));
        expect(screen.getByRole('button', { name: 'Queues' })).toHaveAttribute('aria-pressed', 'true');
        expect(container.textContent).toContain('Background jobs with retries');

        fireEvent.click(screen.getByRole('button', { name: 'Red oxide' }));
        expect(container.firstElementChild).toHaveAttribute('data-paint', 'oxide');
    });
});
