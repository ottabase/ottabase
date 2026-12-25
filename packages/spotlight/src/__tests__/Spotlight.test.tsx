import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Spotlight } from '../Spotlight';
import { SpotlightProvider } from '../SpotlightProvider';
import type { SpotlightResult, SpotlightSearch } from '../types';
import { useSpotlightSource } from '../useSpotlightResults';

const entry = (id: string, more: Partial<SpotlightResult> = {}): SpotlightResult => ({ id, label: id, ...more });
const PAGES = [entry('Cache keys'), entry('Cache viewer'), entry('Docs', { fallback: true })];

const box = () => screen.getByRole('combobox');
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
const options = () => screen.queryAllByRole('option').map((option) => option.textContent);
const selected = () => screen.queryAllByRole('option', { selected: true }).map((option) => option.textContent);
/** Past the wait after the last key, and the answer that follows it. */
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));

describe('Spotlight', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('answers from the entries at hand without a wait', () => {
        render(<Spotlight open defaultResults={PAGES} />);
        type('cache');
        expect(options()).toEqual(['Cache keys', 'Cache viewer']);
        expect(selected()).toEqual(['Cache keys']);
    });

    it('adds what a server finds under them, and leaves the row somebody moved to alone', async () => {
        const posts: SpotlightSearch = async () => [entry('A post about cache')];
        const sources = [posts];
        render(<Spotlight open defaultResults={PAGES} alsoSearch={sources} />);
        type('cache');
        fireEvent.keyDown(box(), { key: 'ArrowDown' });
        expect(selected()).toEqual(['Cache viewer']);

        await settle();
        expect(options()).toEqual(['Cache keys', 'Cache viewer', 'A post about cache']);
        expect(selected()).toEqual(['Cache viewer']);
    });

    it('asks once, after the typing, and stops a question that newer words replaced', async () => {
        const signals: AbortSignal[] = [];
        const posts = vi.fn<SpotlightSearch>((_query, signal) => {
            signals.push(signal!);
            return new Promise(() => undefined);
        });
        const sources = [posts];
        render(<Spotlight open alsoSearch={sources} />);
        type('c');
        type('cac');
        await settle();
        expect(posts.mock.calls.map(([query]) => query)).toEqual(['cac']);
        type('cache');
        expect(signals[0].aborted).toBe(true);
        await settle();
        expect(posts.mock.calls.map(([query]) => query)).toEqual(['cac', 'cache']);
    });

    it('keeps the entries when a server that is searched beside them fails', async () => {
        const sources: SpotlightSearch[] = [async () => Promise.reject(new Error('offline'))];
        render(<Spotlight open defaultResults={PAGES} alsoSearch={sources} />);
        type('cache');
        await settle();
        expect(options()).toEqual(['Cache keys', 'Cache viewer']);
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('says that nothing was found, out loud, and offers somewhere to look', () => {
        const onSelect = vi.fn();
        render(<Spotlight open defaultResults={[...PAGES, entry('Blog', { fallback: true, onSelect })]} />);
        type('xyzzy');
        expect(screen.getByRole('status')).toHaveTextContent('Nothing called “xyzzy”');
        expect(options()).toEqual(['Docs', 'Blog']);
        fireEvent.keyDown(box(), { key: 'ArrowDown' });
        fireEvent.keyDown(box(), { key: 'Enter' });
        expect(onSelect).toHaveBeenCalledOnce();
    });

    it('clears on "Clear search", also from the keyboard, and opens nothing', () => {
        const onSelect = vi.fn();
        const onOpenChange = vi.fn();
        render(<Spotlight open onOpenChange={onOpenChange} defaultResults={[entry('Cache keys', { onSelect })]} />);
        type('cache');
        const clear = screen.getByRole('button', { name: 'Clear search' });
        clear.focus();
        // The key goes to the button, whose own click does the clearing
        expect(fireEvent.keyDown(clear, { key: 'Enter' })).toBe(true);
        expect(onSelect).not.toHaveBeenCalled();
        fireEvent.click(clear);
        expect(box()).toHaveValue('');
        expect(document.activeElement).toBe(box());
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('names its list only while there is one', () => {
        render(<Spotlight open defaultResults={[entry('Cache keys')]} />);
        expect(box()).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
        type('xyzzy');
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(box()).not.toHaveAttribute('aria-controls');
        expect(box()).toHaveAttribute('aria-expanded', 'false');
    });

    it('has a way out for a finger', () => {
        const onOpenChange = vi.fn();
        render(<Spotlight open onOpenChange={onOpenChange} />);
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});

describe('useSpotlightSource', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    const posts: SpotlightSearch = async () => [entry('A post')];
    const Blog = () => {
        useSpotlightSource('blog', posts);
        return null;
    };

    it('searches there for as long as the component is on the page', async () => {
        const app = (blog: boolean) => <SpotlightProvider shortcuts={['mod+k']}>{blog && <Blog />}</SpotlightProvider>;
        const { rerender } = render(app(true));
        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        type('post');
        await settle();
        expect(options()).toEqual(['A post']);

        rerender(app(false));
        type('posts');
        await settle();
        expect(options()).toEqual([]);
    });
});
