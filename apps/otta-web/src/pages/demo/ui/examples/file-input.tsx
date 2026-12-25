import { FileInput, formatFileSize } from '@ottabase/ui';
import { useState } from 'react';

const LIMIT = 2 * 1024 * 1024;

export default function FileInputExample() {
    const [file, setFile] = useState<File | null>(null);
    return (
        <div className="grid w-full max-w-2xl items-start gap-6 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
                <FileInput
                    accept="image/*"
                    maxSize={LIMIT}
                    imagePreview
                    placeholder="Choose the artwork"
                    hint={`An image, up to ${formatFileSize(LIMIT)}`}
                    onChange={([picked]) => setFile(picked)}
                    onClear={() => setFile(null)}
                />
                <p role="status" className="truncate text-xs text-muted-foreground">
                    {file ? `${file.name}, ${formatFileSize(file.size)}` : 'It stays in your browser here.'}
                </p>
            </div>
            <FileInput
                accept="application/pdf"
                placeholder="Choose the text"
                error="The last upload stopped halfway. Choose the file again."
            />
        </div>
    );
}
