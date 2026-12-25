import { api } from '@/lib/api';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMediaUploads } from '../useMediaUploads';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));

const file = (name: string) => new File(['x'], name, { type: 'text/plain' });

/** Answers each upload by its file's name: "bad" ones are refused. */
function serve() {
    vi.mocked(api).mockImplementation(async (_path, options) => {
        const sent = (options as unknown as { body: FormData }).body.get('file') as File;
        if (sent.name.startsWith('bad')) throw new Error('This file type is not supported.');
        return { file: { id: `id-${sent.name}` } } as never;
    });
}

describe('useMediaUploads', () => {
    beforeEach(serve);

    it('hands over every file that landed, once, when the last is sent', async () => {
        const onUploaded = vi.fn();
        const { result } = renderHook(() => useMediaUploads(onUploaded));
        act(() => result.current.add([file('a'), file('b')]));
        await waitFor(() => expect(result.current.uploads).toHaveLength(0));
        expect(onUploaded.mock.calls).toEqual([[['id-a', 'id-b']]]);
    });

    it('does not lose the files that landed when the last one fails', async () => {
        const onUploaded = vi.fn();
        const { result } = renderHook(() => useMediaUploads(onUploaded));
        act(() => result.current.add([file('a'), file('bad')]));
        await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(['id-a']));
        await waitFor(() => expect(result.current.uploads.map((item) => item.state)).toEqual(['failed']));
        expect(result.current.uploads[0].error).toBe('This file type is not supported.');
    });

    it('sends a failed file again, and forgets a dismissed one', async () => {
        const onUploaded = vi.fn();
        const { result } = renderHook(() => useMediaUploads(onUploaded));
        act(() => result.current.add([file('bad-1'), file('bad-2')]));
        await waitFor(() => expect(result.current.uploads.map((item) => item.state)).toEqual(['failed', 'failed']));
        act(() => result.current.dismiss(result.current.uploads[1].key));
        vi.mocked(api).mockResolvedValue({ file: { id: 'id-1' } } as never);
        act(() => result.current.retry(result.current.uploads[0].key));
        await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(['id-1']));
        await waitFor(() => expect(result.current.uploads).toHaveLength(0));
    });
});
