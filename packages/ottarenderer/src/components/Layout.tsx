import type { CSSProperties } from 'react';
import { BlockList } from '../scope';
import type { Block, BlockRenderer } from '../types';

export type LayoutPreset = '1-1' | '1-3' | '3-1' | '1-2' | '2-1' | '1-1-1';

/** Column content from LayoutTool: nested Editor.js output */
interface LayoutColumnData {
    content?: { blocks?: Block[] };
}

export interface LayoutData {
    preset?: LayoutPreset;
    columns?: LayoutColumnData[];
}

/** Preset → each column's share of the row. Shares, not percentages: the gap comes out of them first. */
const PRESET_SHARES: Record<LayoutPreset, number[]> = {
    '1-1': [1, 1],
    '1-3': [1, 3],
    '3-1': [3, 1],
    '1-2': [1, 2],
    '2-1': [2, 1],
    '1-1-1': [1, 1, 1],
};

/**
 * Multi-column layout. Columns render through the enclosing OttaRenderer's scope, so nested blocks
 * use the same renderers and share the document's heading ids. On a narrow screen they stack.
 */
const Layout: BlockRenderer<LayoutData> = ({ data }) => {
    const preset = data?.preset && PRESET_SHARES[data.preset] ? data.preset : '1-1';
    const columns = data?.columns ?? [];
    if (!columns.length) return null;
    const shares = PRESET_SHARES[preset];
    const tracks = shares.map((share) => `minmax(0, ${share}fr)`).join(' ');
    return (
        <div
            className="otta-layout not-prose"
            data-layout-preset={preset}
            data-col-count={shares.length}
            role="group"
            style={{ '--otta-columns': tracks } as CSSProperties}
        >
            {shares.map((_, idx) => {
                const blocks = columns[idx]?.content?.blocks ?? [];
                return (
                    <div key={idx} className="otta-layout__column" data-col={idx}>
                        {blocks.length > 0 ? (
                            <BlockList blocks={blocks} />
                        ) : (
                            <div className="otta-layout__empty" aria-hidden="true" />
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default Layout;
