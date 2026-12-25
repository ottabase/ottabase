/** The words in a post's blocks, for the version compare. */
import type { OutputData } from '@ottabase/ottaeditor';

export function extractTextFromBlocks(data: OutputData | null | undefined): string {
    if (!data?.blocks) return '';
    let textResult = '';

    for (const block of data.blocks) {
        const blockText = getTextFromData(block.data);
        if (blockText) {
            if (block.type === 'header') {
                textResult += '# ' + blockText + '\n\n';
            } else if (block.type === 'list') {
                const items = block.data?.items;
                if (Array.isArray(items)) {
                    for (const item of items) {
                        textResult += '- ' + (typeof item === 'string' ? item : getTextFromData(item)) + '\n';
                    }
                    textResult += '\n';
                }
            } else {
                textResult += blockText + '\n\n';
            }
        }
    }
    return textResult.trim();
}

/** The text of a single block's data */
function getTextFromData(value: unknown): string {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return value.toString();
    if (typeof value !== 'object') return '';
    const data = value as Record<string, unknown>;

    let text = '';
    // Common EditorJS fields
    if (data.text && typeof data.text === 'string') text += ' ' + data.text;
    if (data.title && typeof data.title === 'string') text += ' ' + data.title;
    if (data.message && typeof data.message === 'string') text += ' ' + data.message;
    if (data.caption && typeof data.caption === 'string') text += ' ' + data.caption;

    if (data.items && Array.isArray(data.items)) {
        for (const item of data.items) {
            if (typeof item === 'string') text += ' ' + item;
            else if (item && typeof item === 'object') text += ' ' + getTextFromData(item);
        }
    }

    if (data.content && Array.isArray(data.content)) {
        // Table data
        for (const row of data.content) {
            if (Array.isArray(row)) {
                for (const cell of row) {
                    text += ' ' + (typeof cell === 'string' ? cell : getTextFromData(cell));
                }
            }
        }
    }

    // Support for layout blocks (nested columns)
    if (data.columns && Array.isArray(data.columns)) {
        for (const col of data.columns) {
            if (col.content) {
                // Recursive call to extract text from nested blocks
                text += ' ' + extractTextFromBlocks(col.content);
            }
        }
    }

    return text.trim();
}
