import { Skeleton } from '@ottabase/ui';
import { lazy, Suspense } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';

const EditorClient = lazy(() => import('./EditorClient').then((mod) => ({ default: mod.EditorClient })));

export function OttaEditorDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Write as you would on paper. Each paragraph, picture, table or step is a block you can move, and it is saved as data, never as HTML." />
            <Suspense
                fallback={
                    <div aria-busy="true">
                        <span className="sr-only">Loading the editor</span>
                        <Skeleton className="h-[36rem] rounded-2xl" />
                    </div>
                }
            >
                <EditorClient />
            </Suspense>
        </div>
    );
}
