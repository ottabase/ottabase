import { CountBadge, TreeView, type TreeNode } from '@ottabase/ui';
import { FileText, Folder, LockKeyhole } from 'lucide-react';
import { useState } from 'react';

const DRAWERS: (TreeNode & { count?: number; children?: (TreeNode & { count?: number })[] })[] = [
    {
        id: 'type',
        label: 'Type',
        icon: <Folder />,
        count: 42,
        children: [
            {
                id: 'caslon',
                label: 'Caslon',
                icon: <Folder />,
                children: [
                    { id: 'caslon-12', label: 'Twelve point', icon: <FileText /> },
                    { id: 'caslon-18', label: 'Eighteen point', icon: <FileText /> },
                ],
            },
            { id: 'gill', label: 'Gill Sans', icon: <FileText /> },
        ],
    },
    {
        id: 'plates',
        label: 'Plates',
        icon: <Folder />,
        count: 7,
        children: [{ id: 'monogram', label: 'M and P, monogram', icon: <FileText /> }],
    },
    { id: 'foil', label: 'Foil', icon: <LockKeyhole />, disabled: true },
];

export default function TreeViewExample() {
    const [picked, setPicked] = useState<string | null>('Eighteen point');
    return (
        <div className="grid w-full max-w-xl items-center gap-8 sm:grid-cols-[15rem_minmax(0,1fr)]">
            <TreeView
                aria-label="Drawers"
                items={DRAWERS}
                defaultExpanded={['type', 'caslon']}
                defaultSelected="caslon-18"
                onSelectedChange={(_, node) => setPicked(node ? String(node.label) : null)}
                renderItem={(node) => (
                    <span className="flex flex-1 items-center justify-between gap-3">
                        {node.label}
                        {'count' in node && node.count ? <CountBadge>{node.count}</CountBadge> : null}
                    </span>
                )}
                className="rounded-xl border bg-card p-2 shadow-xs"
            />
            <p className="text-balance text-center font-heading text-2xl font-semibold tracking-[-0.03em] sm:text-left">
                {picked ?? 'Nothing picked'}
            </p>
        </div>
    );
}
