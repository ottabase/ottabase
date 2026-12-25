import { describe, expect, it } from 'vitest';
import { countWords } from '../useWordCount';

describe('countWords', () => {
    it('counts what the author wrote and leaves out the editor’s own labels', () => {
        const canvas = document.createElement('div');
        canvas.innerHTML = `
            <div class="ce-block"><div class="ce-block__content"><p contenteditable="true">Four words of text.</p></div></div>
            <div class="ce-block"><div class="ce-block__content"><div class="oe-block">
                <div class="oe-block__header">Steps Edit Preview</div>
                <div class="oe-block__preview">Cut the paper</div>
            </div></div></div>
            <div class="ce-toolbar">Add a block</div>`;
        expect(countWords(canvas)).toBe(7);
    });

    it('does not count marks as words', () => {
        const canvas = document.createElement('div');
        canvas.innerHTML = `<div class="ce-block__content"><p contenteditable="true">one — two</p></div>`;
        expect(countWords(canvas)).toBe(2);
    });
});
