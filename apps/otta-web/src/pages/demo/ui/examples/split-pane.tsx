import { Button, SplitPane } from '@ottabase/ui';

export default function SplitPaneExample() {
    return (
        <div className="h-52 w-full overflow-hidden rounded-xl border">
            <SplitPane split="vertical" defaultSize="42%" minWidth={150} maxWidth={420}>
                <div className="flex h-full flex-col justify-end bg-card p-5">
                    <span className="font-heading text-lg font-semibold tracking-[-0.03em]">Drag the line</span>
                    <span className="text-sm text-muted-foreground">or focus it and use the arrows</span>
                </div>
                <div className="flex h-full items-end p-5">
                    <Button asChild variant="outline" size="sm">
                        <a href="/demo/split-pane">Its own page</a>
                    </Button>
                </div>
            </SplitPane>
        </div>
    );
}
