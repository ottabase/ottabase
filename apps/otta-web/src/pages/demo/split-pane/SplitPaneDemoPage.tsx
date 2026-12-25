import { SplitPane, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { File, FileCode2, FolderOpen, Terminal } from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

const FILES = [
    { name: 'app.tsx', icon: FileCode2 },
    { name: 'router.tsx', icon: FileCode2 },
    { name: 'brand.json', icon: File },
];

/** A workbench small enough to read and real enough to want: files, an editor, and a terminal under it. */
function Workbench({ split, snap }: { split: 'vertical' | 'horizontal'; snap: boolean }) {
    const [file, setFile] = useState(FILES[0].name);
    return (
        <SplitPane
            key={`${split}-${snap}`}
            split={split}
            defaultSize={split === 'vertical' ? 220 : 160}
            minWidth={140}
            maxWidth={420}
            minHeight={96}
            maxHeight={300}
            snapPoints={snap ? [160, 220, 320] : undefined}
            snapThreshold={24}
        >
            <div className="flex h-full flex-col gap-px bg-background p-3">
                <span className="flex items-center gap-2 px-2 pb-2 text-sm font-medium">
                    <FolderOpen className="size-4 text-primary" />
                    my-app
                </span>
                {FILES.map(({ name, icon: Icon }) => (
                    <button
                        key={name}
                        type="button"
                        aria-pressed={file === name}
                        onClick={() => setFile(name)}
                        className="flex h-8 items-center gap-2 rounded-md px-2 font-mono text-[0.8125rem] text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                    >
                        <Icon className="draw-line size-4 shrink-0" />
                        <span className="truncate">{name}</span>
                    </button>
                ))}
            </div>
            <SplitPane split="horizontal" defaultSize="64%" minHeight={96}>
                <div className="flex h-full flex-col gap-2 overflow-hidden bg-card p-5">
                    <span className="font-mono text-[0.8125rem] text-muted-foreground">{file}</span>
                    {/* The shape of a file, not a file */}
                    {[72, 54, 0, 38, 83, 61, 46].map((width, index) => (
                        <span
                            key={index}
                            className="h-2 rounded-full bg-secondary"
                            style={{ width: `${width}%`, opacity: width ? 1 : 0 }}
                        />
                    ))}
                </div>
                <div
                    data-brand-scope="terminal"
                    className="flex h-full items-start gap-2 overflow-hidden bg-background p-4 font-mono text-[0.8125rem] text-foreground"
                >
                    <Terminal className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>
                        pnpm dev
                        <span className="block text-muted-foreground">ready on localhost:3003</span>
                    </span>
                </div>
            </SplitPane>
        </SplitPane>
    );
}

export function SplitPaneDemoPage() {
    const [split, setSplit] = useState<'vertical' | 'horizontal'>('vertical');
    const [snap, setSnap] = useState(false);
    const code = [
        '<SplitPane',
        `    split="${split}"`,
        split === 'vertical'
            ? '    defaultSize={220}\n    minWidth={140}\n    maxWidth={420}'
            : '    defaultSize={160}\n    minHeight={96}\n    maxHeight={300}',
        ...(snap ? ['    snapPoints={[160, 220, 320]}'] : []),
        '>',
        '    <Files />',
        '    <SplitPane split="horizontal" defaultSize="64%">',
        '        <Editor />',
        '        <Terminal />',
        '    </SplitPane>',
        '</SplitPane>',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Two panes and a divider you can drag, nudge with the arrow keys, or snap to the sizes you choose. Nest them for a workbench." />

            <Stage
                title="Drag any divider"
                bleed
                className="h-[26rem]"
                code={code}
                controls={
                    <>
                        <StageControl label="First split">
                            <ToggleGroup
                                type="single"
                                value={split}
                                onValueChange={(value) => value && setSplit(value as typeof split)}
                                aria-label="First split"
                            >
                                <ToggleGroupItem value="vertical">Side by side</ToggleGroupItem>
                                <ToggleGroupItem value="horizontal">Stacked</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Snap to 160, 220 and 320" htmlFor="split-snap">
                            <Switch id="split-snap" checked={snap} onCheckedChange={setSnap} />
                        </StageControl>
                    </>
                }
            >
                <Workbench split={split} snap={snap} />
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Sizes in pixels or percent',
                        text: 'Start at 220 or at 30%. A percentage keeps its share when the window changes.',
                    },
                    {
                        title: 'Limits you set',
                        text: 'minWidth and maxWidth side by side, minHeight and maxHeight stacked. The divider stops there.',
                    },
                    {
                        title: 'Works from the keyboard',
                        text: 'The divider takes focus. Arrows move it 1% or 10px, Home and End jump to the limits.',
                    },
                ]}
            />
        </div>
    );
}
