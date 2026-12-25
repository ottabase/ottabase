import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DefaultExport, { HelloBox } from '../index';

const box = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-slot="hello-box"]')!;

describe('HelloBox', () => {
    it('greets the world until it is told a name', () => {
        const { container, rerender } = render(<HelloBox />);
        expect(box(container).textContent).toBe('Hello, World');
        rerender(<HelloBox name="Ada" />);
        expect(box(container).textContent).toBe('Hello, Ada');
    });

    it('takes its colours from the app and names none of its own', () => {
        const { container } = render(<HelloBox />);
        const written = container.innerHTML;
        expect(written).toContain('var(--card');
        expect(written).toContain('var(--primary');
        expect(written).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    });

    it('puts your classes and styles on the box, and yours win', () => {
        const { container } = render(<HelloBox className="mine" style={{ padding: '2px' }} />);
        expect(box(container).className).toBe('mine');
        expect(box(container).style.padding).toBe('2px');
        expect(box(container).style.display).toBe('inline-block');
    });

    it('is the default export as well', () => {
        expect(DefaultExport).toBe(HelloBox);
    });
});
