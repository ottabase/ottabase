import { fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileUploader } from '../client/FileUploader';
import { describeLimits, explainFailure, sortOut } from '../client/words';

describe('FileUploader', () => {
    it('forwards the purpose to the upload request', async () => {
        const sent: FormData[] = [];
        const OriginalXhr = XMLHttpRequest;
        // The setup mock defines `send` per instance; wrap it to capture the request body.
        globalThis.XMLHttpRequest = class extends OriginalXhr {
            constructor() {
                super();
                const original = this.send;
                this.send = vi.fn((data: FormData) => {
                    sent.push(data);
                    return original(data);
                }) as typeof this.send;
            }
        } as typeof XMLHttpRequest;

        try {
            const { getByLabelText } = render(<FileUploader purpose="attachment" autoUpload />);
            fireEvent.change(getByLabelText('File input'), {
                target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] },
            });

            await waitFor(() => expect(sent).toHaveLength(1));
            expect(sent[0].get('purpose')).toBe('attachment');
        } finally {
            globalThis.XMLHttpRequest = OriginalXhr;
        }
    });
});

describe('what the uploader says', () => {
    const file = (name: string, type: string, size = 10) => new File(['x'.repeat(size)], name, { type });

    it('takes the files that fit and names the ones that do not', () => {
        const { fits, problems } = sortOut(
            [file('a.png', 'image/png'), file('b.pdf', 'application/pdf'), file('c.png', 'image/png', 3000)],
            { maxFiles: 5, maxFileSize: 2048, acceptedFileTypes: ['image/*'] },
            0,
        );
        expect(fits.map((f) => f.name)).toEqual(['a.png']);
        expect(problems).toEqual([
            'b.pdf is not one of the kinds taken here: images.',
            'c.png is 2.93 KB. Choose one under 2 KB.',
        ]);
    });

    it('keeps to the number of files once the list is full', () => {
        const limits = { maxFiles: 3 };
        expect(sortOut([file('a', ''), file('b', '')], limits, 2).fits).toHaveLength(1);
        expect(sortOut([file('a', '')], limits, 3)).toEqual({
            fits: [],
            problems: ['That is all 3. Remove one to add another.'],
        });
    });

    it('describes the limits in words', () => {
        expect(
            describeLimits({
                maxFiles: 3,
                maxFileSize: 5 * 1024 * 1024,
                acceptedFileTypes: ['image/*', 'application/pdf'],
            }),
        ).toBe('Images and PDF, up to 5 MB each, 3 at most');
        expect(describeLimits({ maxFiles: 1 })).toBe('Any file');
    });

    it('keeps the words the server gave and explains the ones it did not', () => {
        expect(explainFailure('This organization is over its storage quota.')).toBe(
            'This organization is over its storage quota.',
        );
        expect(explainFailure('Upload failed with status 401')).toBe('Sign in to upload files.');
        expect(explainFailure('Network error during upload')).toContain('try again');
    });

    it('says in the page why a file was refused, and still tells the host', () => {
        const onUploadError = vi.fn();
        const { getByLabelText, getByRole, queryByText } = render(
            <FileUploader acceptedFileTypes={['image/*']} onUploadError={onUploadError} />,
        );
        fireEvent.change(getByLabelText('File input'), { target: { files: [file('notes.pdf', 'application/pdf')] } });
        expect(getByRole('alert').textContent).toContain('notes.pdf is not one of the kinds taken here');
        expect(onUploadError).toHaveBeenCalledTimes(1);
        expect(queryByText('Upload the file')).toBeNull();
    });

    it('opens the file picker from the keyboard, and a second choice replaces a single file', () => {
        const { getByLabelText, getByRole, getAllByRole } = render(<FileUploader />);
        expect(getByRole('button', { name: /Drop a file here/ }).tagName).toBe('BUTTON');
        fireEvent.change(getByLabelText('File input'), { target: { files: [file('one.txt', 'text/plain')] } });
        fireEvent.change(getByLabelText('File input'), { target: { files: [file('two.txt', 'text/plain')] } });
        expect(getAllByRole('listitem').map((row) => row.querySelector('p')?.textContent)).toEqual(['two.txt']);
    });
});
