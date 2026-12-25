import { OverflowList, ResizableHandle, ResizablePanel, ResizablePanelGroup, Tag } from '@ottabase/ui';

const INKS = ['Oxide', 'Monsoon', 'Kasavu gold', 'Leaf', 'Plum', 'Lamp black', 'Rose madder', 'Slate', 'Ivory'];

export default function OverflowListExample() {
    return (
        <ResizablePanelGroup direction="horizontal" className="w-full max-w-xl">
            <ResizablePanel defaultSize={70} minSize={28}>
                <OverflowList
                    items={INKS}
                    renderItem={(ink) => <Tag>{ink}</Tag>}
                    className="h-14 gap-1.5 rounded-l-xl border border-r-0 bg-card px-4"
                />
            </ResizablePanel>
            <ResizableHandle withHandle aria-label="Width of the list" />
            <ResizablePanel minSize={10}>
                <div className="h-14 rounded-r-xl border border-l-0 border-dashed" />
            </ResizablePanel>
        </ResizablePanelGroup>
    );
}
