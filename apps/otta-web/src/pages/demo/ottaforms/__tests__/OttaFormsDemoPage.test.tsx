import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@ottabase/forms/react', () => ({
    ModelCrud: ({ config, header }: { config: { entity: string }; header?: ReactNode }) => (
        <div>
            {header}
            <span data-testid="selected-model">{config.entity}</span>
        </div>
    ),
    ModelForm: () => <form aria-label="Made from the model" />,
}));

vi.mock('../../DemoPageHeader', () => ({
    DemoPageHeader: ({ title, description }: { title: string; description: string }) => (
        <header>
            <h1>{title}</h1>
            <p>{description}</p>
        </header>
    ),
}));

import { OttaFormsDemoPage } from '../OttaFormsDemoPage';

describe('OttaFormsDemoPage', () => {
    it('keeps Users as an explicit protected auto-CRUD demonstration', () => {
        render(<OttaFormsDemoPage />);

        // Marked as protected before it is opened, and nothing about it is shown until then
        const users = screen.getByRole('radio', { name: /Users/ });
        expect(within(users).getByLabelText('Protected')).toBeTruthy();
        expect(screen.queryByText('Expected 403')).toBeNull();
        expect(screen.getByTestId('selected-model').textContent).not.toBe('users');

        fireEvent.click(users);

        expect(screen.getByText('Closed on purpose')).toBeTruthy();
        expect(screen.getByText('Expected 403')).toBeTruthy();
        expect(screen.getByText(/metadata never grants API access/i)).toBeTruthy();
        expect(screen.getByTestId('selected-model').textContent).toBe('users');
    });

    it('puts a field in the model and takes it out again, but never the last one', () => {
        render(<OttaFormsDemoPage />);

        fireEvent.click(screen.getByRole('button', { name: 'Put website in' }));
        expect(screen.getByRole('button', { name: 'Take website out' }).getAttribute('aria-pressed')).toBe('true');
        for (const name of ['author', 'genre', 'pages', 'summary', 'website']) {
            fireEvent.click(screen.getByRole('button', { name: `Take ${name} out` }));
        }
        expect(screen.getByRole('button', { name: 'Take title out' }).hasAttribute('disabled')).toBe(true);
    });
});
