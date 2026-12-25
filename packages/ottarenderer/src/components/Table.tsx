import { Inline, inlineToText } from '../inline';
import type { BlockRenderer } from '../types';

export interface TableData {
    withHeadings?: boolean;
    stretched?: boolean;
    content?: string[][];
}

/** "14", "1,200.50", "$9", "82%", "120 gsm": an amount, maybe with a sign, a currency or a short unit. */
const AMOUNT = /^[-+−]?[$€£₹¥]?\s?(?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:\.\d+)?\s?(?:%|[a-zA-Z]{1,4})?$/;

/** Which columns hold only amounts. They are set flush right, so their digits line up. */
export function numericColumns(rows: string[][], cols: number): boolean[] {
    return Array.from({ length: cols }, (_, c) => {
        const cells = rows.map((row) => inlineToText(row[c])).filter(Boolean);
        return cells.length > 1 && cells.every((cell) => AMOUNT.test(cell));
    });
}

/** A data table. Cells keep their inline formatting; the wrapper scrolls instead of breaking the column. */
const Table: BlockRenderer<TableData> = ({ data }) => {
    const rows = (data?.content ?? []).filter((row) => Array.isArray(row));
    if (rows.length === 0) return null;
    const cols = Math.max(...rows.map((r) => r.length));
    const pad = (row: string[]) => Array.from({ length: cols }, (_, i) => row[i] ?? '');
    const head = data?.withHeadings ? pad(rows[0]!) : null;
    const body = data?.withHeadings ? rows.slice(1) : rows;
    const numeric = numericColumns(body, cols);
    return (
        <div className="otta-table-wrap" data-stretched={data?.stretched || undefined}>
            <table className="otta-table">
                {head && (
                    <thead>
                        <tr>
                            {head.map((cell, i) => (
                                <th key={i} scope="col" data-numeric={numeric[i] || undefined}>
                                    <Inline html={cell} />
                                </th>
                            ))}
                        </tr>
                    </thead>
                )}
                <tbody>
                    {body.map((row, r) => (
                        <tr key={r}>
                            {pad(row).map((cell, c) => (
                                <td key={c} data-numeric={numeric[c] || undefined}>
                                    <Inline html={cell} />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export default Table;
