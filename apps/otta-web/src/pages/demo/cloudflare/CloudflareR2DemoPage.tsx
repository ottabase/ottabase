import { RelativeTime } from '@/components/RelativeTime';
import { api } from '@/lib/api';
import {
    Button,
    ConfirmDialog,
    Field,
    FieldGroup,
    FieldLabel,
    FileInput,
    formatFileSize,
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
    InputGroupText,
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemMedia,
    ItemTitle,
    SkeletonRows,
} from '@ottabase/ui';
import { Archive, ArrowDownToLine, FileImage, FileText, RefreshCw, Trash2, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { CallLog, literal, ModeTag, useCalls, useOwnerMode, Wire } from './service';

const ENDPOINT = '/api/cloudflare/r2';
/** The route reads and writes nowhere else in the bucket. */
const FOLDER = 'demo/';

interface R2Object {
    key: string;
    size: number;
    uploaded: string;
    httpMetadata?: { contentType?: string };
}

const note = (text: string, name: string) => new File([text], name, { type: 'text/plain' });
const SAMPLE = [
    note('FH-1042, wedding invitations. Two colours on cotton, 120 copies. Approved.', 'proof-fh-1042.txt'),
    note('Cotton white, 600 gsm, 40 sheets. Order more before Thursday.', 'paper-list.txt'),
];

/** By name first: a listing does not always say what kind of file it is. */
function iconFor({ key, httpMetadata }: R2Object): LucideIcon {
    const type = httpMetadata?.contentType ?? '';
    if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(key)) return FileImage;
    if (type.includes('zip') || /\.(zip|gz|tar)$/i.test(key)) return Archive;
    return FileText;
}

/** A print of the bytes, to tell whether what came down is what went up. Null where the browser has no such thing. */
async function printOf(blob: Blob): Promise<string | null> {
    if (!crypto.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function saveAs(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

export function CloudflareR2DemoPage() {
    const mode = useOwnerMode();
    const { calls, busy, call } = useCalls(mode);
    const [file, setFile] = useState<File | null>(null);
    const [name, setName] = useState('');
    const [picks, setPicks] = useState(0);
    const [objects, setObjects] = useState<R2Object[] | null>(null);
    const [missed, setMissed] = useState(false);
    const [latest, setLatest] = useState<string | null>(null);
    const prints = useRef(new Map<string, string>());
    const started = useRef(false);
    const sample = useRef(new Map(SAMPLE.map((one) => [FOLDER + one.name, one] as const)));

    const list = useCallback(async () => {
        const answer = await call<{ objects?: R2Object[] }>(
            {
                verb: 'List',
                on: FOLDER,
                note: (found) => `${found.objects?.length ?? 0} ${found.objects?.length === 1 ? 'file' : 'files'}`,
            },
            () => api(ENDPOINT, { params: { list: 'true' } }),
            () => ({
                objects: [...sample.current].map(([key, one]) => ({
                    key,
                    size: one.size,
                    uploaded: new Date(one.lastModified).toISOString(),
                    httpMetadata: { contentType: one.type },
                })),
            }),
        );
        setMissed(answer === undefined);
        setObjects((before) => answer?.objects ?? before ?? []);
    }, [call]);

    useEffect(() => {
        if (mode === 'checking' || started.current) return;
        started.current = true;
        void list();
    }, [mode, list]);

    const pick = (picked: File | undefined) => {
        if (!picked) return;
        setFile(picked);
        setName(picked.name);
    };

    const send = async () => {
        if (!file) return;
        const key = FOLDER + name.trim();
        const done = await call(
            { verb: 'Put', on: key, note: () => `${formatFileSize(file.size)} went up` },
            () => {
                const body = new FormData();
                body.append('file', file);
                body.append('key', key);
                return api(ENDPOINT, { method: 'POST', body });
            },
            () => sample.current.set(key, new File([file], name.trim(), { type: file.type, lastModified: Date.now() })),
        );
        if (!done) return;
        const print = await printOf(file);
        if (print) prints.current.set(key, print);
        setLatest(key);
        setFile(null);
        setName('');
        // A finished upload empties the picker
        setPicks((count) => count + 1);
        await list();
    };

    const fetchBack = async (object: R2Object) => {
        const known = prints.current.get(object.key);
        let same = false;
        const blob = await call<Blob>(
            {
                verb: 'Get',
                on: object.key,
                note: (got) => `${formatFileSize(got.size)} came down${same ? ', byte for byte the same' : ''}`,
            },
            async () => {
                const got = await api<Blob>(ENDPOINT, { params: { key: object.key }, responseType: 'blob' });
                same = known !== undefined && known === (await printOf(got));
                return got;
            },
            () => sample.current.get(object.key) ?? new Blob(),
        );
        if (blob) saveAs(blob, object.key.slice(FOLDER.length));
    };

    const remove = async (object: R2Object) => {
        const done = await call(
            { verb: 'Delete', on: object.key, note: () => 'gone' },
            () => api(ENDPOINT, { method: 'DELETE', params: { key: object.key } }),
            () => {
                sample.current.delete(object.key);
                return {};
            },
        );
        if (!done) return;
        prints.current.delete(object.key);
        await list();
    };

    const ready = mode !== 'checking' && busy === null;
    const shown = literal(FOLDER + (name.trim() || 'proof.pdf'));
    const code = [
        "import { createR2Client } from '@ottabase/cf/r2';",
        '',
        'const files = createR2Client({ bucket: env.OBCF_R2_PRIVATE });',
        '',
        `await files.put(${shown}, await file.arrayBuffer(), {`,
        '    httpMetadata: { contentType: file.type },',
        '});',
        `const { data } = await files.get(${shown}); // null when it is not there`,
        `await files.list({ prefix: ${literal(FOLDER)} });`,
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="A bucket for files of any size. What people upload, what the app makes, what you want to keep."
                actions={<ModeTag mode={mode} />}
            />

            <Stage
                title="Send a file up, take it down again"
                description={
                    mode === 'sample'
                        ? 'This one keeps the files in the page. The live one writes to the app’s private bucket, so it is for the app’s owner.'
                        : 'This is the app’s private bucket, and only its demo folder. Nobody else can open these files.'
                }
                code={code}
                language="ts"
                bleed
            >
                <Wire icon={Archive} name="R2" busy={busy !== null} className="px-4 pb-8 pt-10" />
                <div className="grid items-start gap-x-10 gap-y-8 px-4 pb-10 sm:px-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            void send();
                        }}
                    >
                        <FieldGroup className="gap-5">
                            <Field>
                                <FieldLabel htmlFor="r2-file">File</FieldLabel>
                                <FileInput
                                    key={picks}
                                    id="r2-file"
                                    placeholder="Choose a file"
                                    hint="Anything goes"
                                    onChange={([picked]) => pick(picked)}
                                    onClear={() => {
                                        setFile(null);
                                        setName('');
                                    }}
                                    loading={busy === 'Put'}
                                />
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="r2-name">Keep it as</FieldLabel>
                                <InputGroup>
                                    <InputGroupAddon>
                                        <InputGroupText className="font-mono text-[0.8125rem]">{FOLDER}</InputGroupText>
                                    </InputGroupAddon>
                                    <InputGroupInput
                                        id="r2-name"
                                        value={name}
                                        onChange={(event) => setName(event.target.value)}
                                        placeholder="proof.pdf"
                                        className="font-mono text-[0.8125rem]"
                                        autoComplete="off"
                                        spellCheck={false}
                                    />
                                </InputGroup>
                            </Field>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button type="submit" disabled={!ready || !file || !name.trim()}>
                                    Send it up
                                </Button>
                                {!file && (
                                    <Button
                                        variant="ghost"
                                        disabled={!ready}
                                        onClick={() =>
                                            pick(
                                                note(
                                                    `Written in the browser at ${new Date().toISOString()}`,
                                                    'note.txt',
                                                ),
                                            )
                                        }
                                    >
                                        Make a sample file
                                    </Button>
                                )}
                            </div>
                        </FieldGroup>
                    </form>

                    <section aria-label="Files in the bucket" className="flex min-w-0 flex-col gap-2">
                        <div className="flex min-h-8 items-center justify-between gap-3">
                            <h3 className="text-sm font-medium">In the bucket</h3>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Look again"
                                title="Look again"
                                disabled={!ready}
                                onClick={() => void list()}
                            >
                                <RefreshCw className="draw-line" />
                            </Button>
                        </div>
                        {objects === null ? (
                            <SkeletonRows label="Loading the files" rows={3} className="bg-card" />
                        ) : objects.length === 0 ? (
                            <div className="grid min-h-40 place-items-center rounded-xl border border-dashed border-input px-6 text-center text-sm text-muted-foreground">
                                {missed
                                    ? 'The bucket did not answer, so this may not be all of it.'
                                    : 'Nothing here yet. The first file you send shows up in this box.'}
                            </div>
                        ) : (
                            <ItemGroup className="max-h-80 divide-y overflow-y-auto rounded-xl border bg-card shadow-xs">
                                {objects.map((object) => {
                                    const Icon = iconFor(object);
                                    const short = object.key.slice(FOLDER.length);
                                    return (
                                        <Item
                                            key={object.key}
                                            size="sm"
                                            className={
                                                object.key === latest
                                                    ? 'animate-in rounded-none duration-slow ease-theme fade-in slide-in-from-left-4'
                                                    : 'rounded-none'
                                            }
                                        >
                                            <ItemMedia variant="icon">
                                                <Icon />
                                            </ItemMedia>
                                            <ItemContent className="min-w-0">
                                                <ItemTitle className="w-full">
                                                    <span className="truncate" title={object.key}>
                                                        {short}
                                                    </span>
                                                </ItemTitle>
                                                <ItemDescription>
                                                    {formatFileSize(object.size)},{' '}
                                                    <RelativeTime value={object.uploaded} />
                                                </ItemDescription>
                                            </ItemContent>
                                            <ItemActions className="gap-0">
                                                <Button
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    aria-label={`Download ${short}`}
                                                    title="Download"
                                                    disabled={!ready}
                                                    onClick={() => void fetchBack(object)}
                                                >
                                                    <ArrowDownToLine className="draw-line" />
                                                </Button>
                                                <ConfirmDialog
                                                    tone="destructive"
                                                    trigger={
                                                        <Button
                                                            variant="ghost"
                                                            size="icon-sm"
                                                            aria-label={`Delete ${short}`}
                                                            title="Delete"
                                                            disabled={!ready}
                                                        >
                                                            <Trash2 className="draw-line" />
                                                        </Button>
                                                    }
                                                    title={`Delete ${short}`}
                                                    description="The file leaves the bucket for good. This cannot be undone."
                                                    primaryActionText="Delete the file"
                                                    onConfirm={() => void remove(object)}
                                                />
                                            </ItemActions>
                                        </Item>
                                    );
                                })}
                            </ItemGroup>
                        )}
                    </section>
                </div>
                <CallLog calls={calls} mode={mode} />
            </Stage>

            <Facts
                items={[
                    {
                        title: 'One bucket for each kind',
                        text: 'Public files, private files and backups live in three buckets, so a mistake in one cannot open another.',
                    },
                    {
                        title: 'Not for people’s uploads',
                        text: 'This is the bare bucket. Uploads go through the files service, which checks each one and knows whose it is.',
                    },
                    {
                        title: 'No fee to read it out',
                        text: 'Cloudflare charges for what is stored and for the requests, not for the bytes that leave.',
                    },
                ]}
            />
        </div>
    );
}
