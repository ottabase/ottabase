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
        expect(screen.getByText('Pope Julius II')).toBeTruthy();
        expect(screen.queryByText('Mona Lisa')).toBeNull();

        // The same list, signed in somewhere else
        fireEvent.click(screen.getByRole('radio', { name: 'Leonardo & Co.' }));
        expect(screen.queryByText('Pope Julius II')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Mark paid: Mona Lisa' }));
        expect(screen.queryByRole('button', { name: 'Mark paid: Mona Lisa' })).toBeNull();

        fireEvent.change(screen.getByLabelText('Customer'), { target: { value: 'Hypatia' } });
        fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '12' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add invoice' }));
        expect(screen.getByText('Hypatia')).toBeTruthy();
    });

    it('follows one invoice from the sign-in to the record, by press and by key', () => {
        render(<HomePage />);
        const moments = within(screen.getByRole('tablist', { name: /one invoice/i }));
        const panel = () => screen.getByRole('tabpanel');
        expect(moments.getAllByRole('tab')).toHaveLength(5);
        expect(panel()).toHaveTextContent('Michelangelo signs in.');

        // A keyboard or a screen reader clicks without a pointer
        fireEvent.click(moments.getByRole('tab', { name: 'Sent' }), { detail: 0 });
        expect(panel()).toHaveTextContent('The invoice goes out.');
        expect(panel()).toHaveAccessibleName('Sent');

        fireEvent.keyDown(moments.getByRole('tab', { name: 'Sent' }), { key: 'End' });
        const last = moments.getByRole('tab', { name: 'Record' });
        expect(last).toHaveFocus();
        expect(last).toHaveAttribute('aria-selected', 'true');
        expect(moments.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toEqual([last]);
        expect(within(panel()).getByRole('link', { name: /audit log/i })).toHaveAttribute(
            'href',
            '/docs/packages/audit',
        );
        expect(panel()).toHaveTextContent('Raphael tried to invite himself. Refused.');
    });

    it('steps through the invoice with two buttons, and starts again at the end', () => {
        render(<HomePage />);
        const panel = () => screen.getByRole('tabpanel');
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(panel()).toHaveAccessibleName('Sign in');
        for (const next of ['Invoice', 'Sent', 'Paid', 'Record']) {
            fireEvent.click(screen.getByRole('button', { name: `On to ${next}` }));
            expect(panel()).toHaveAccessibleName(next);
        }
        expect(panel()).toHaveTextContent('5 of 5');
        fireEvent.click(screen.getByRole('button', { name: 'Back to Paid' }));
        expect(panel()).toHaveAccessibleName('Paid');
        fireEvent.click(screen.getByRole('button', { name: 'On to Record' }));
        fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
        expect(panel()).toHaveAccessibleName('Sign in');
    });

    it('marks what only looks like a finished app as a sample', () => {
        render(<HomePage />);
        expect(screen.getAllByText('Sample implementation')).toHaveLength(2);
    });

    it('keeps a place for the rows the policy holds back', () => {
        const { container } = render(<HomePage />);
        const held = () => container.querySelectorAll('[data-made="method"] li[aria-hidden]');
        expect(held()).toHaveLength(2);
        fireEvent.click(screen.getByRole('radio', { name: 'Leonardo & Co.' }));
        expect(held()).toHaveLength(3);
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
