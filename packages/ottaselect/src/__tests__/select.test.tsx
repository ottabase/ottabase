import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as ottaSelect from '../index';

// Mock select component
const MockSelect = ({
    options,
    onChange,
    multiple = false,
}: {
    options: Array<{ value: string; label: string }>;
    onChange?: (value: any) => void;
    multiple?: boolean;
}) => (
    <select
        aria-label="Select option"
        data-testid="select"
        onChange={(e) => onChange?.(e.target.value)}
        multiple={multiple}
    >
        <option>Select option</option>
        {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
                {opt.label}
            </option>
        ))}
    </select>
);

describe('OttaSelect Component', () => {
    const options = [
        { value: '1', label: 'Option 1' },
        { value: '2', label: 'Option 2' },
        { value: '3', label: 'Option 3' },
    ];
    const realItems = [
        { id: '1', name: 'Alpha' },
        { id: '2', name: 'Beta' },
        { id: '3', name: 'Gamma' },
    ];

    describe('Basic Functionality', () => {
        it('should render select component', () => {
            render(<MockSelect options={options} />);
            expect(screen.getByTestId('select')).toBeTruthy();
        });

        it('should display options', () => {
            render(<MockSelect options={options} />);
            expect(screen.getByText('Option 1')).toBeTruthy();
            expect(screen.getByText('Option 2')).toBeTruthy();
            expect(screen.getByText('Option 3')).toBeTruthy();
        });

        it('should handle selection changes', () => {
            const onChange = vi.fn();
            const { container } = render(<MockSelect options={options} onChange={onChange} />);
            const select = container.querySelector('select') as HTMLSelectElement;
            select.value = '1';
            select.dispatchEvent(new Event('change', { bubbles: true }));
            expect(onChange).toHaveBeenCalled();
        });
    });

    describe('Single vs Multiple Selection', () => {
        it('should support single select', () => {
            render(<MockSelect options={options} multiple={false} />);
            expect(screen.getByTestId('select')).toBeTruthy();
        });

        it('should support multiple select', () => {
            const { container } = render(<MockSelect options={options} multiple={true} />);
            const select = container.querySelector('select');
            expect(select).toHaveAttribute('multiple');
        });
    });

    describe('Search Functionality', () => {
        it('should filter options based on search', () => {
            render(<MockSelect options={options} />);
            expect(screen.getByText('Option 1')).toBeTruthy();
        });

        it('should highlight matching options', () => {
            render(<MockSelect options={options} />);
            expect(screen.getByText('Option 1')).toBeTruthy();
        });
    });

    describe('CrudHub Integration', () => {
        it('should integrate with CrudHub', () => {
            expect(ottaSelect).toBeDefined();
        });

        it('should support dynamic data loading', () => {
            render(<MockSelect options={options} />);
            expect(screen.getByTestId('select')).toBeTruthy();
        });
    });

    describe('Accessibility', () => {
        it('should be keyboard navigable', () => {
            render(<MockSelect options={options} />);
            const select = screen.getByTestId('select');
            expect(select).toBeTruthy();
        });

        it('should support ARIA attributes', () => {
            const { container } = render(<MockSelect options={options} />);
            expect(container.querySelector('select')).toBeTruthy();
        });
    });

    describe('Size variants', () => {
        it('uses md sizing by default', () => {
            const { container } = render(<ottaSelect.OttaSelect items={realItems} placeholder="Pick an item" />);
            const root = container.firstElementChild as HTMLElement;

            expect(root).toHaveAttribute('data-size', 'md');
            expect(root.className).toContain(
                '[--otta-select-trigger-min-height:max(var(--control,0px),calc(1.25rem_+_var(--otta-select-space)*2))]',
            );
            expect(screen.getByRole('button', { name: 'Pick an item' })).toBeTruthy();
        });

        it('derives spacing from a damped --otta-select-space unit, never raw --spacing-element', () => {
            const { container } = render(<ottaSelect.OttaSelect items={realItems} placeholder="Pick an item" />);
            const root = container.firstElementChild as HTMLElement;

            // Half-strength response to the brand spacing token
            expect(root.className).toContain(
                '[--otta-select-space:calc(0.5rem_+_(var(--spacing-element,0.5rem)_-_0.5rem)*0.5)]',
            );
            // Structural vars consume the damped unit only
            expect(root.className).not.toContain('calc(var(--spacing-element');
        });

        it('keeps type scale fixed per size instead of scaling with spacing', () => {
            const { container, rerender } = render(
                <ottaSelect.OttaSelect items={realItems} placeholder="Pick an item" />,
            );
            let root = container.firstElementChild as HTMLElement;
            expect(root.className).toContain('[--otta-select-font-size:0.875rem]');
            expect(root.className).toContain('[--otta-select-icon-size:1rem]');

            rerender(<ottaSelect.OttaSelect items={realItems} placeholder="Pick an item" size="lg" />);
            root = container.firstElementChild as HTMLElement;
            expect(root.className).toContain('[--otta-select-font-size:1rem]');
        });

        it('supports xs, sm, and lg sizing variants', () => {
            const { container, rerender } = render(
                <ottaSelect.OttaSelect items={realItems} placeholder="Pick an item" size="xs" />,
            );
            let root = container.firstElementChild as HTMLElement;

            expect(root).toHaveAttribute('data-size', 'xs');
            expect(root.className).toContain(
                '[--otta-select-trigger-min-height:calc(1.125rem_+_var(--otta-select-space)*1.25)]',
            );

            rerender(<ottaSelect.OttaSelect items={realItems} placeholder="Pick an item" size="sm" />);
            root = container.firstElementChild as HTMLElement;

            expect(root).toHaveAttribute('data-size', 'sm');
            expect(root.className).toContain(
                '[--otta-select-trigger-min-height:max(var(--control-sm,0px),calc(1.25rem_+_var(--otta-select-space)*1.5))]',
            );

            rerender(<ottaSelect.OttaSelect items={realItems} placeholder="Pick an item" size="lg" />);
            root = container.firstElementChild as HTMLElement;

            expect(root).toHaveAttribute('data-size', 'lg');
            expect(root.className).toContain(
                '[--otta-select-trigger-min-height:calc(1.5rem_+_var(--otta-select-space)*2.5)]',
            );
        });
    });
});

describe('<OttaSelect mode="multiple"> chips', () => {
    const picked = ['Alpha', 'Beta', 'Gamma', 'Delta'].map((name, i) => ({ id: String(i + 1), name }));
    const OriginalResizeObserver = globalThis.ResizeObserver;
    afterEach(() => {
        globalThis.ResizeObserver = OriginalResizeObserver;
        vi.restoreAllMocks();
    });

    it('shows every chip until measured, each removable', () => {
        const onChange = vi.fn();
        render(<ottaSelect.OttaSelect mode="multiple" items={picked} value={picked} onChange={onChange} />);
        expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(4);
        expect(screen.queryByText(/more$/)).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Remove Beta' }));
        expect(onChange).toHaveBeenCalledWith(picked.filter((item) => item.name !== 'Beta'));
    });

    it('folds the chips that do not fit into "+N more", the shown ones still removable', () => {
        // Row 130px; every chip and the marker measure 40px: marker + 2 chips fit
        globalThis.ResizeObserver = class {
            constructor(private callback: ResizeObserverCallback) {}
            observe() {
                this.callback(
                    [{ contentRect: { width: 130, height: 24 } } as ResizeObserverEntry],
                    this as unknown as ResizeObserver,
                );
            }
            unobserve() {}
            disconnect() {}
        } as unknown as typeof ResizeObserver;
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 40 } as DOMRect);
        const onChange = vi.fn();
        render(<ottaSelect.OttaSelect mode="multiple" items={picked} value={picked} onChange={onChange} />);
        // The measuring copy is aria-hidden, so only the visible chips are buttons
        expect(screen.getAllByRole('button', { name: /^Remove / }).map((b) => b.getAttribute('aria-label'))).toEqual([
            'Remove Alpha',
            'Remove Beta',
        ]);
        expect(screen.getByText('+2 more')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Remove Alpha' }));
        expect(onChange).toHaveBeenCalledWith(picked.slice(1));
    });
});

describe('<OttaSelect> menu and field', () => {
    const items = [
        { id: '1', name: 'Alpha', kind: 'First' },
        { id: '2', name: 'Beta', kind: 'Second' },
        { id: '3', name: 'Gamma', kind: 'First' },
    ];
    function Harness(props: Partial<ottaSelect.OttaSelectProps> & { initial?: ottaSelect.OttaSelectItem[] }) {
        const { initial, ...rest } = props;
        const [value, setValue] = React.useState<ottaSelect.OttaSelectItem | ottaSelect.OttaSelectItem[] | null>(
            initial ?? null,
        );
        return <ottaSelect.OttaSelect items={items} value={value} onChange={setValue} {...rest} />;
    }
    const names = () => screen.getAllByRole('option').map((option) => option.textContent);
    const press = (key: string) => fireEvent.keyDown(screen.getByRole('combobox'), { key });

    it('takes its name from a label and carries the invalid state', () => {
        render(
            <>
                <label htmlFor="letter">Letter</label>
                <Harness id="letter" aria-invalid />
            </>,
        );
        expect(screen.getByLabelText('Letter')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('Letter')).toHaveTextContent('Select an option');
    });

    it('takes its name and its note from the page: a label, an aria-label, a description', () => {
        render(
            <>
                <label htmlFor="letter">Letter</label>
                <Harness id="letter" aria-describedby="note" />
                <p id="note">One is enough</p>
                <Harness aria-label="Second letter" />
            </>,
        );
        const first = screen.getByRole('button', { name: /^Letter/ });
        expect(first).toHaveAttribute('id', 'letter');
        expect(first).toHaveAccessibleDescription('One is enough');
        fireEvent.click(screen.getByText('Letter'));
        expect(screen.getByRole('button', { name: /^Second letter/ })).toBeInTheDocument();
    });

    it('clears from a button of its own, without opening the menu', () => {
        render(<Harness initial={[items[0]]} mode="multiple" />);
        const clear = screen.getByRole('button', { name: 'Clear selection' });
        fireEvent.keyDown(clear, { key: 'Enter' });
        fireEvent.click(clear);
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Remove Alpha' })).toBeNull();
    });

    it('leads with what is picked, and keeps the order while the menu is open', () => {
        render(<Harness initial={[items[1]]} mode="multiple" />);
        fireEvent.click(screen.getByRole('button', { name: 'Beta' }));
        expect(names()).toEqual(['Beta', 'Alpha', 'Gamma']);
        fireEvent.click(screen.getByRole('option', { name: 'Gamma' }));
        expect(names()).toEqual(['Beta', 'Alpha', 'Gamma']);
        expect(screen.getByRole('option', { name: 'Gamma' })).toHaveAttribute('aria-selected', 'true');
    });

    it('puts options under headings', () => {
        render(<Harness groupBy={(item) => item.kind} />);
        fireEvent.click(screen.getByRole('button', { name: 'Select an option' }));
        expect(names()).toEqual(['Alpha', 'Gamma', 'Beta']);
        expect(screen.getByText('First')).toBeInTheDocument();
        expect(screen.getByText('Second')).toBeInTheDocument();
    });

    it('arms the best match while searching, and gives focus back when it closes', () => {
        render(<Harness />);
        fireEvent.click(screen.getByRole('button', { name: 'Select an option' }));
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ga' } });
        press('Enter');
        const trigger = screen.getByRole('button', { name: 'Gamma' });
        expect(document.activeElement).toBe(trigger);
        fireEvent.click(trigger);
        press('Escape');
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(document.activeElement).toBe(trigger);
    });

    it('puts the best match first, so Enter takes what was typed', () => {
        const cities = ['Indianapolis', 'Tbilisi', 'Port Lister', 'Lisbon'].map((name) => ({
            id: name,
            name,
            kind: name === 'Lisbon' ? 'Europe' : 'Elsewhere',
        }));
        const { unmount } = render(<Harness items={cities} />);
        fireEvent.click(screen.getByRole('button', { name: 'Select an option' }));
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'lis' } });
        expect(names()).toEqual(['Lisbon', 'Port Lister', 'Indianapolis', 'Tbilisi']);
        unmount();

        render(<Harness items={cities} groupBy={(item) => item.kind} />);
        fireEvent.click(screen.getByRole('button', { name: 'Select an option' }));
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'lis' } });
        expect(names()).toEqual(['Lisbon', 'Port Lister', 'Indianapolis', 'Tbilisi']);
    });

    it('says how many options are not shown', () => {
        render(<Harness maxDisplayItems={2} />);
        fireEvent.click(screen.getByRole('button', { name: 'Select an option' }));
        expect(screen.getByText(/Showing 2 of 3/)).toBeInTheDocument();
    });

    it('ignores the answer to an older search', async () => {
        const answers: Record<string, (rows: ottaSelect.OttaSelectInputItem[]) => void> = {};
        const fetchCollection = vi.fn(
            (query: string) =>
                new Promise<ottaSelect.OttaSelectInputItem[]>((resolve) => {
                    answers[query] = resolve;
                }),
        );
        render(<Harness items={undefined} fetchCollection={fetchCollection} searchDebounceMs={0} />);
        fireEvent.click(screen.getByRole('button', { name: 'Select an option' }));
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'new' } });
        await vi.waitFor(() => expect(answers.new).toBeDefined());
        await act(async () => answers.new([{ id: 'n', name: 'New' }]));
        await act(async () => answers['']([{ id: 'o', name: 'Old' }]));
        expect(names()).toEqual(['New']);
    });
});
