// @ts-nocheck - @editorjs/embed ships without type declarations
/**
 * The official embed tool draws a block from its own list of services and throws for any other, so a post that came in
 * through an import or the API showed "The block can not be displayed correctly" where readers see the page. A service
 * it does not know is drawn by the renderer instead, and its data goes back out exactly as it came in.
 */
import Embed from '@editorjs/embed';
import { OttaRenderer } from '@ottabase/ottarenderer';
import { createRoot } from 'react-dom/client';
import { h } from '../../ui/kit';

export default class EmbedTool extends Embed {
    private root = null;

    render() {
        const { service } = this.data;
        if (!service || EmbedTool.services?.[service]) return super.render();
        const box = h('div', { className: 'cdx-block oe-block__render-only' });
        this.root ??= createRoot(box);
        this.root.render(
            <OttaRenderer
                data={{ blocks: [{ id: 'embed', type: 'embed', data: this.data }] }}
                className="oe-block__render"
            />,
        );
        // Not kept as `element`: the base class reads its caption field from there, and this one has none to read
        return box;
    }

    destroy() {
        const root = this.root;
        this.root = null;
        // Outside the current render pass: Editor.js may be in the middle of removing the block
        if (root) setTimeout(() => root.unmount(), 0);
    }
}
