import { fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useFileDrop } from '../useFileDrag';

const held = { types: ['Files'], files: [new File(['x'], 'a.png', { type: 'image/png' })], items: [] };

function Page({ onFiles, scoped }: { onFiles: (files: File[]) => void; scoped: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useFileDrop(onFiles, true, scoped ? ref : undefined);
    return (
        <>
            <nav>rail</nav>
            <div role="dialog">
                <p>heading</p>
                <div ref={ref}>library</div>
            </div>
        </>
    );
}

// fireEvent answers false when the event was prevented, which is what keeps the browser on the page
describe('useFileDrop', () => {
    it('takes a file dropped anywhere on the page', () => {
        const onFiles = vi.fn();
        const { getByText } = render(<Page onFiles={onFiles} scoped={false} />);
        expect(fireEvent.dragOver(getByText('rail'), { dataTransfer: held })).toBe(false);
        expect(fireEvent.drop(getByText('rail'), { dataTransfer: held })).toBe(false);
        expect(onFiles.mock.calls[0][0][0].name).toBe('a.png');
    });

    it('takes only what lands in its dialog, and still keeps the browser on the page', () => {
        const onFiles = vi.fn();
        const { getByText } = render(<Page onFiles={onFiles} scoped />);
        expect(fireEvent.drop(getByText('rail'), { dataTransfer: held })).toBe(false);
        expect(onFiles).not.toHaveBeenCalled();
        fireEvent.drop(getByText('heading'), { dataTransfer: held });
        expect(onFiles).toHaveBeenCalledTimes(1);
    });

    it('leaves a dragged link alone', () => {
        const onFiles = vi.fn();
        const { getByText } = render(<Page onFiles={onFiles} scoped={false} />);
        const link = { types: ['text/uri-list'], files: [], items: [] };
        expect(fireEvent.dragOver(getByText('rail'), { dataTransfer: link })).toBe(true);
        expect(fireEvent.drop(getByText('rail'), { dataTransfer: link })).toBe(true);
        expect(onFiles).not.toHaveBeenCalled();
    });
});
