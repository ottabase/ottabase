import { act } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import EmbedTool from './EmbedTool';

const api = { styles: { block: 'cdx-block', input: 'cdx-input' }, i18n: { t: (text: string) => text } };
const make = (data: object) => new (EmbedTool as any)({ data, api, readOnly: false });

describe('EmbedTool', () => {
    beforeAll(() => (EmbedTool as any).prepare({}));

    it('leaves the services it knows to the official tool', () => {
        const el = make({ service: 'youtube', source: 'https://youtu.be/x', embed: 'https://www.youtube.com/embed/x' });
        expect(el.render().className).toContain('embed-tool');
    });

    it('draws a service it does not know, and gives its data back unchanged', async () => {
        const data = {
            service: 'page',
            source: 'https://example.com/a',
            embed: 'https://example.com/a',
            width: 960,
            height: 540,
            caption: 'A page in a frame',
        };
        const tool = make(data);
        let el!: HTMLElement;
        await act(async () => {
            el = tool.render();
        });
        expect(el.textContent).toContain('A page in a frame');
        expect(tool.save()).toEqual(data);
    });
});
