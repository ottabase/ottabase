import {
    BlockPalette,
    DEFAULT_PLUGIN_NAMES,
    useOttaEditor,
    type BlockToolConstructable,
    type OutputData,
    type UseOttaEditorOptions,
} from '@ottabase/ottaeditor';
import { Button, cn, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Facts, Stage, StageControl } from '../Stage';
import CustomAlertPlugin from './CustomAlertPlugin';

const LETTER: OutputData = {
    blocks: [
        { type: 'header', data: { text: 'How to repot a fern', level: 2 } },
        {
            type: 'paragraph',
            data: {
                text: 'A fern tells you when it has had enough of its pot: the water runs <i>straight through</i>, and the roots come up for air. Pick a <b>grey day</b>, and give yourself an hour.',
            },
        },
        {
            type: 'steps',
            data: {
                items: [
                    { title: 'Water it the night before', content: 'Damp roots bend. Dry ones snap.' },
                    { title: 'Go up one size', content: 'Two fingers of room all round, and no more.' },
                    { title: 'Leave it in the shade', content: 'A week is enough. Then back to its window.' },
                ],
            },
        },
        {
            type: 'quote',
            data: {
                text: 'The best time was in spring. The next best is today.',
                caption: 'The fern',
                alignment: 'left',
            },
        },
        { type: 'paragraph', data: { text: '' } },
    ],
};

const NOTICE: OutputData = {
    blocks: [
        { type: 'header', data: { text: 'The lift is out on Thursday', level: 2 } },
        {
            type: 'alert',
            data: {
                type: 'warning',
                title: 'From nine until noon',
                message: 'Take the stairs by the post room, or ask at the desk and we will carry things up for you.',
            },
        },
        {
            type: 'paragraph',
            data: { text: 'Pick another colour above the notice, or type straight into it.' },
        },
    ],
};

const LETTER_OPTIONS: UseOttaEditorOptions = {
    defaultPlugins: 'all',
    placeholder: 'Write something, or press / for a block',
    minHeight: 420,
};

const NOTICE_OPTIONS: UseOttaEditorOptions = {
    defaultPlugins: [DEFAULT_PLUGIN_NAMES.HEADER, DEFAULT_PLUGIN_NAMES.PARAGRAPH, DEFAULT_PLUGIN_NAMES.INLINE_SPOILER],
    additionalPlugins: [
        {
            name: 'alert',
            tool: CustomAlertPlugin as unknown as BlockToolConstructable,
            config: { defaultType: 'info' } as Record<string, unknown>,
        },
    ],
    placeholder: 'Write something',
    minHeight: 300,
};

const LETTER_CODE = `const { editorRef, editor, save, undo, redo } = useOttaEditor({
    defaultPlugins: 'all',
    data: post.content,
});

<div ref={editorRef} />
<BlockPalette editor={editor} />`;

const NOTICE_CODE = `useOttaEditor({
    defaultPlugins: ['header', 'paragraph', 'inlineSpoiler'],
    additionalPlugins: [
        { name: 'alert', tool: AlertBlock, config: { defaultType: 'info' } },
    ],
});`;

/** An editor on a stage, with what can be added to it or what it saves alongside. */
function LiveEditor({
    title,
    description,
    options,
    sample,
    code,
    palette = false,
}: {
    title: string;
    description?: ReactNode;
    options: UseOttaEditorOptions;
    sample: OutputData;
    code: string;
    palette?: boolean;
}) {
    const [side, setSide] = useState<'blocks' | 'data'>(palette ? 'blocks' : 'data');
    const [saved, setSaved] = useState<OutputData>(sample);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const saveRef = useRef<() => Promise<OutputData | null>>(async () => null);

    // What is written is read a moment after the typing stops
    const readSoon = useCallback(() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(async () => {
            const data = await saveRef.current();
            if (data) setSaved(data);
        }, 250);
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);

    const editor = useOttaEditor({ ...options, data: sample, onChange: readSoon });
    saveRef.current = editor.save;

    return (
        <Stage
            title={title}
            description={description}
            bleed
            className="grid lg:grid-cols-[minmax(0,1fr)_21rem]"
            code={code}
            controls={
                <>
                    {palette && (
                        <StageControl label="Beside it">
                            <ToggleGroup
                                type="single"
                                value={side}
                                onValueChange={(value) => value && setSide(value as typeof side)}
                                aria-label="Beside it"
                            >
                                <ToggleGroupItem value="blocks">Blocks to add</ToggleGroupItem>
                                <ToggleGroupItem value="data">What it saves</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                    )}
                    <div className="ml-auto flex items-center gap-1">
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Undo"
                            title="Undo"
                            disabled={!editor.canUndo}
                            onClick={() => void editor.undo()}
                        >
                            <Undo2 />
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Redo"
                            title="Redo"
                            disabled={!editor.canRedo}
                            onClick={() => void editor.redo()}
                        >
                            <Redo2 />
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            disabled={!editor.isReady}
                            onClick={() => {
                                void editor.render(sample);
                                setSaved(sample);
                            }}
                        >
                            <RotateCcw className="draw-line" />
                            Start over
                        </Button>
                    </div>
                </>
            }
        >
            {/* The canvas styles itself: no prose wrapper */}
            <div className="min-w-0 bg-card px-4 py-8 sm:px-6 lg:max-h-[42rem] lg:overflow-y-auto">
                <div ref={editor.editorRef} />
            </div>
            <aside
                aria-label={side === 'blocks' ? 'Blocks to add' : 'What it saves'}
                className="max-h-80 min-w-0 overflow-y-auto border-t lg:max-h-[42rem] lg:border-l lg:border-t-0 [&_[data-slot=code-block]]:min-h-full [&_[data-slot=code-block]]:rounded-none [&_[data-slot=code-block]]:border-0"
            >
                <div className={cn('p-3', side !== 'blocks' && 'hidden')}>
                    <BlockPalette editor={editor.editor} />
                </div>
                {side === 'data' && (
                    <CodeBlock
                        code={JSON.stringify(
                            saved.blocks.map(({ type, data }) => ({ type, data })),
                            null,
                            2,
                        )}
                        language="json"
                    />
                )}
            </aside>
        </Stage>
    );
}

export function EditorClient() {
    return (
        <>
            <LiveEditor
                title="Write in it"
                description="Press / for a block, select words to style them, or drop a picture in."
                options={LETTER_OPTIONS}
                sample={LETTER}
                code={LETTER_CODE}
                palette
            />
            <LiveEditor
                title="Bring your own block"
                description="Two of the usual blocks and one written for this page, in under two hundred lines."
                options={NOTICE_OPTIONS}
                sample={NOTICE}
                code={NOTICE_CODE}
            />
            <Facts
                items={[
                    {
                        title: 'Data, not markup',
                        text: 'Every block is a type and its fields. The renderer turns them into a page, and they export as Markdown.',
                    },
                    {
                        title: 'Looks like the page',
                        text: 'The canvas has the measure, type and spacing of a published post, so there is nothing to preview.',
                    },
                    {
                        title: 'Load only what you use',
                        text: 'Name the blocks you want, leave the rest out, and add your own with the same kit.',
                    },
                ]}
            />
        </>
    );
}
