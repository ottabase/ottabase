import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    AdvancedImageTool,
    BLOCKS,
    BlockPalette,
    DEFAULT_PLUGIN_NAMES,
    getDefaultPlugins,
    LinkTool,
    MediaLibraryTool,
    OttaEditor,
    type OttaEditorPlugin,
} from '../index';

const editorWith = (plugins: OttaEditorPlugin[], tools = {}) => {
    const editor = new OttaEditor({ holder: document.createElement('div'), tools });
    editor.registerPlugins(plugins);
    return editor;
};
const offered = () => screen.queryAllByTitle(/^Insert /).map((button) => button.title.replace('Insert ', ''));
const plugin = (name: string, tool: unknown) => ({ name, tool }) as OttaEditorPlugin;

describe("the 'all' preset", () => {
    const names = getDefaultPlugins('all').map((entry) => entry.name);

    it('loads every block of the registry, except the two that need something from the app', () => {
        const missing = BLOCKS.map((block) => block.type).filter((type) => !names.includes(type));
        // A media picker, and a route that fetches the address someone typed
        expect(missing).toEqual(['mediaLibrary', 'linkTool']);
    });

    it('has pictures', () => {
        expect(getDefaultPlugins([DEFAULT_PLUGIN_NAMES.IMAGE])[0]?.tool).toBe(AdvancedImageTool);
    });
});

describe('<BlockPalette>', () => {
    afterEach(cleanup);

    it('offers what the editor has loaded, and nothing it cannot insert', () => {
        const { rerender } = render(<BlockPalette editor={editorWith(getDefaultPlugins('all'))} />);
        expect(offered()).toContain('Image');
        expect(offered()).not.toContain('From library');
        expect(offered()).not.toContain('Link preview');

        rerender(<BlockPalette editor={editorWith(getDefaultPlugins(['header', 'list']))} />);
        // Editor.js always has its paragraph
        expect(offered()).toEqual(['Text', 'Heading', 'List']);
    });

    it('offers the other two once the app has added them', () => {
        const more = [plugin('mediaLibrary', MediaLibraryTool), plugin('linkTool', LinkTool)];
        render(<BlockPalette editor={editorWith([...getDefaultPlugins('all'), ...more])} />);
        expect(offered()).toEqual(expect.arrayContaining(['From library', 'Link preview']));
    });

    it('counts a tool given in the config, and `available` narrows it further', () => {
        const editor = editorWith(getDefaultPlugins(['header', 'list']), { quote: { class: class {} } });
        const { rerender } = render(<BlockPalette editor={editor} />);
        expect(offered()).toEqual(['Text', 'Heading', 'List', 'Quote']);
        rerender(<BlockPalette editor={editor} available={['list', 'table']} />);
        expect(offered()).toEqual(['List']);
    });

    it('shows the same list, switched off, while the editor loads', () => {
        const { rerender } = render(<BlockPalette editor={null} />);
        const loading = offered();
        expect(screen.getByTitle('Insert Heading').hasAttribute('disabled')).toBe(true);
        rerender(<BlockPalette editor={editorWith(getDefaultPlugins('all'))} />);
        expect(offered()).toEqual(loading);
    });

    it('inserts the block', () => {
        const editor = editorWith(getDefaultPlugins('all'));
        const insert = vi.spyOn(editor, 'insertBlock').mockImplementation(() => {});
        const onInsert = vi.fn();
        render(<BlockPalette editor={editor} onInsert={onInsert} />);
        fireEvent.click(screen.getByTitle('Insert Image'));
        expect(insert).toHaveBeenCalledWith('image');
        expect(onInsert).toHaveBeenCalledWith('image');
    });
});
