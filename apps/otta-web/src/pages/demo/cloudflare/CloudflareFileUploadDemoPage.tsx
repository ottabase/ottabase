import { FileUploader } from '@ottabase/ottaupload/client';
import { formatFileSize, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { useState } from 'react';
import { DemoAccountButton, DemoAccountNote, useDemoGate } from '../DemoAccountGate';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

const KINDS = {
    any: { label: 'Anything', types: undefined },
    image: { label: 'Images', types: ['image/*'] },
    pdf: { label: 'PDF', types: ['application/pdf'] },
} as const;

const LIMIT = 10 * 1024 * 1024;

export function CloudflareFileUploadDemoPage() {
    const [variant, setVariant] = useState<'dropzone' | 'button'>('dropzone');
    const [kind, setKind] = useState<keyof typeof KINDS>('any');
    const [many, setMany] = useState(true);
    const [auto, setAuto] = useState(false);
    const [kept, setKept] = useState<string[]>([]);
    // Without an account the files stay in the browser: chosen, listed, and not sent
    const locked = useDemoGate() !== null;
    const [chosen, setChosen] = useState<File[]>([]);

    const types = KINDS[kind].types;
    const code = [
        '<FileUploader',
        ...(variant === 'button' ? ['    variant="button"'] : []),
        `    maxFiles={${many ? 5 : 1}}`,
        '    maxFileSize={10 * 1024 * 1024}',
        ...(types ? [`    acceptedFileTypes={['${types[0]}']}`] : []),
        ...(auto ? ['    autoUpload'] : []),
        '    onUploadComplete={(files) => save(files)}',
        '/>',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="A place to drop files, honest progress for each one, and a service behind it that checks and stores them in R2." />

            <DemoAccountNote />

            <Stage
                title="Drop a few files"
                description={
                    locked
                        ? 'Choose some and see what happens to them. Nothing leaves your browser until you have an account.'
                        : 'These uploads are real. They go to your files, where you can look at them or delete them.'
                }
                code={code}
                controls={
                    <>
                        <StageControl label="Looks like">
                            <ToggleGroup
                                type="single"
                                value={variant}
                                onValueChange={(value) => value && setVariant(value as typeof variant)}
                                aria-label="Looks like"
                            >
                                <ToggleGroupItem value="dropzone">Drop zone</ToggleGroupItem>
                                <ToggleGroupItem value="button">Button</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Takes">
                            <ToggleGroup
                                type="single"
                                value={kind}
                                onValueChange={(value) => value && setKind(value as typeof kind)}
                                aria-label="Takes"
                            >
                                {Object.entries(KINDS).map(([value, { label }]) => (
                                    <ToggleGroupItem key={value} value={value}>
                                        {label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Several at once" htmlFor="upload-many">
                            <Switch id="upload-many" checked={many} onCheckedChange={setMany} />
                        </StageControl>
                        <StageControl label="Upload right away" htmlFor="upload-auto">
                            <Switch id="upload-auto" checked={auto} onCheckedChange={setAuto} />
                        </StageControl>
                    </>
                }
            >
                <div className="flex w-full max-w-xl flex-col gap-4">
                    <FileUploader
                        key={`${many}-${kind}`}
                        variant={variant}
                        maxFiles={many ? 5 : 1}
                        maxFileSize={LIMIT}
                        acceptedFileTypes={types ? [...types] : undefined}
                        autoUpload={auto}
                        onUpload={locked ? (files) => setChosen(files.slice(0, many ? 5 : 1)) : undefined}
                    />
                    {locked && (
                        <div aria-live="polite" className="flex flex-col items-start gap-4">
                            {chosen.length > 0 && (
                                <ul className="w-full divide-y border-y text-sm">
                                    {chosen.map((file) => (
                                        <li key={file.name} className="flex justify-between gap-4 py-2.5">
                                            <span className="min-w-0 truncate">{file.name}</span>
                                            <span className="shrink-0 tabular-nums text-muted-foreground">
                                                {formatFileSize(file.size)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <DemoAccountButton>
                                {chosen.length > 1
                                    ? `Create an account to upload ${chosen.length} files`
                                    : 'Create an account to upload'}
                            </DemoAccountButton>
                        </div>
                    )}
                </div>
            </Stage>

            <Stage
                title="Or keep the files yourself"
                description="Give it onUpload and nothing is sent: your code gets the files."
                code={'<FileUploader variant="button" maxFiles={5} onUpload={(files) => read(files)} />'}
            >
                <div className="flex w-full max-w-xl flex-col items-start gap-4">
                    <FileUploader
                        variant="button"
                        maxFiles={5}
                        onUpload={(files) => setKept(files.map((file) => file.name))}
                    />
                    <p role="status" className="break-words text-sm">
                        {kept.length > 0 && (
                            <>
                                <span className="text-muted-foreground">Your code got</span> {kept.join(', ')}
                            </>
                        )}
                    </p>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'The server decides',
                        text: 'It reads the first bytes to learn what a file really is, takes the location out of photos, and keeps to your quota.',
                    },
                    {
                        title: 'Public or private',
                        text: 'Every upload has a purpose. The purpose picks the bucket, the size limit and who may open the file.',
                    },
                    {
                        title: 'Smaller sizes',
                        text: 'With Cloudflare Images bound, a picture gets its small versions as it arrives, so a thumbnail never loads the original.',
                    },
                ]}
            />
        </div>
    );
}
