# @ottabase/ottaeditor

This package is the block editor for posts and pages: headings, text and pictures, and also steps, galleries, reviews
and more. Use it wherever someone writes more than a paragraph. It builds on [Editor.js](https://editorjs.io), and
[`@ottabase/ottarenderer`](../ottarenderer/README.md) shows the result, so the editor looks like the published page.

```tsx
import {
    BlockPalette,
    MediaLibraryTool,
    useOttaEditor,
    type BlockToolConstructable,
    type OutputData,
} from '@ottabase/ottaeditor';
import { Button } from '@ottabase/ui';

const library = [{ name: 'mediaLibrary', tool: MediaLibraryTool as unknown as BlockToolConstructable }];

export function PostEditor({ content, onSave }: { content?: OutputData; onSave: (data: OutputData) => void }) {
    const editor = useOttaEditor({
        data: content,
        placeholder: 'Start writing, or press / for a block',
        additionalPlugins: library,
    });

    async function save() {
        const data = await editor.save();
        if (data) onSave(data);
    }

    return (
        <>
            <div ref={editor.editorRef} />
            <BlockPalette editor={editor.editor} />
            <Button onClick={save} disabled={!editor.isReady}>
                Save
            </Button>
        </>
    );
}
```

Store what `save()` gives you as JSON, and pass it to the renderer. The web app writes blog posts with it, and the demo
is at `/demo/ottaeditor`.

To install it, add `"@ottabase/ottaeditor": "workspace:*"` to your app. The styles come with it when your app compiles
the workspace source, as the web app does. Otherwise import `@ottabase/ottaeditor/styles.css`. For code blocks, import
`@ottabase/ui-code-highlight/styles.css` too. Leave the `div` bare: no `prose` class and no card around it.

> [!NOTE]
>
> The block `mediaLibrary` does not load by itself, because it needs the picker of the web app. Add it as above, or
> leave it out: `BlockPalette` offers only the blocks the editor has loaded. See
> [`@ottabase/medialibrary`](../medialibrary/README.md#let-someone-pick-a-file).

## The hook

| Option                                                      | What it does                                                                            |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `data`                                                      | The content to start with                                                               |
| `defaultPlugins`                                            | `'all'`, or a list of names from `DEFAULT_PLUGIN_NAMES`. Everything if you leave it out |
| `additionalPlugins`                                         | More blocks, as `{ name, tool, config }`                                                |
| `plugins`                                                   | Replaces the whole list                                                                 |
| `placeholder`, `minHeight`, `readOnly`, `autofocus`, `i18n` | As in Editor.js                                                                         |
| `onReady`, `onChange`                                       | When it has loaded, and after each change                                               |
| `enableOnMount`                                             | `false` waits with loading                                                              |

| It returns                               | What it is                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `editorRef`                              | Put it on the element                                                         |
| `editor`                                 | The editor itself, with `insertBlock(type, data)`. `null` until it has loaded |
| `isReady`, `hasUnsavedChanges`           | Where it stands                                                               |
| `save()`, `render(data)`, `clear()`      | Get, replace or empty the content                                             |
| `undo()`, `redo()`, `canUndo`, `canRedo` | History. Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y work too, with Cmd on a Mac          |
| `toggleReadOnly()`                       | Switch between writing and reading                                            |
| `exportJSON()`, `exportMarkdown()`       | The content as text                                                           |

The options are read once, when the editor loads. To show other content later, call `render(data)`.

`BlockPalette` lists the blocks in groups, with a search. Limit it with `available` or `hideGroups`. `onInsert(type)`
tells you which one was chosen.

## The blocks

| Type            | People see     | What it is                                                         |
| --------------- | -------------- | ------------------------------------------------------------------ |
| `paragraph`     | Text           | A paragraph                                                        |
| `header`        | Heading        | Levels 1 to 6                                                      |
| `list`          | List           | Bulleted or numbered, with lists inside                            |
| `checklist`     | Checklist      | Things to do, done or not                                          |
| `quote`         | Quote          | Words and who said them                                            |
| `warning`       | Callout        | A note the reader should not miss                                  |
| `spoiler`       | Spoiler        | Hidden until the reader clicks                                     |
| `delimiter`     | Divider        | A break between parts                                              |
| `image`         | Image          | Uploaded, linked or from the library, with caption, link and shape |
| `mediaLibrary`  | From library   | Picks any file and adds the block that fits it                     |
| `mediaGallery`  | Gallery        | Several pictures in one of five layouts                            |
| `mediaEmbed`    | Video & files  | Video, sound, a PDF or another document                            |
| `beforeAfter`   | Before / after | Two pictures under a line to drag                                  |
| `imageHotspots` | Hotspots       | A picture with numbered notes                                      |
| `layout`        | Columns        | Two or three columns, each an editor of its own                    |
| `table`         | Table          | With or without a heading row                                      |
| `embed`         | Embed          | YouTube, Vimeo, X, CodePen and others                              |
| `linkTool`      | Link preview   | A card for an address. See [Limits](#limits)                       |
| `map`           | Map            | Google Maps or OpenStreetMap                                       |
| `code`          | Code           | With colours, line numbers and marked lines                        |
| `raw`           | HTML           | Your own HTML. Anything unsafe is removed when you save            |
| `cta`           | Button         | A link that asks for a click                                       |
| `steps`         | Steps          | A numbered list with titles                                        |
| `faq`           | FAQ            | Questions and answers                                              |
| `testimonial`   | Testimonial    | What a customer said, in one of five styles                        |
| `review`        | Review         | Stars, pros, cons and a verdict                                    |
| `references`    | References     | Numbered sources or footnotes                                      |
| `disclosure`    | Disclosure     | A note about AI use or a sponsor                                   |

In running text there are bold, italic, underline, marker, code and link, and two of our own: an **annotation**, which
shows a note when the reader points at the words, and a **spoiler** for a few words (Ctrl+Shift+H).

The larger blocks have an Edit and a Preview side. Preview is the renderer itself.

## Pictures in the content

A picture from an upload or the library is stored as `{ key, width, height, variants }`, and an address someone typed as
a string. The addresses are made when the page is shown, so content survives a change of the files domain. Private files
are refused, because anyone may read the page.

`AdvancedImageTool` uploads to `/api/files` with the purpose `media`, up to 10 MB. Change that in its `config` with
`uploadEndpoint`, `purpose` and `maxFileSize`.

## Write a block of your own

```typescript
import { BlockShell, kit, type BlockTool, type BlockToolConstructorOptions } from '@ottabase/ottaeditor';

export class NoteTool implements BlockTool {
    private data: { text: string };
    private shell: BlockShell | null = null;

    static get toolbox() {
        return { title: 'Note', icon: kit.iconEl('callout').innerHTML };
    }

    constructor({ data }: BlockToolConstructorOptions<{ text: string }>) {
        this.data = { text: data?.text ?? '' };
    }

    render() {
        this.shell = new BlockShell({ type: 'note', title: 'Note', icon: 'text', previewable: false });
        this.shell.fields.append(
            kit.field({
                label: 'Note',
                control: kit.textarea({ value: this.data.text, onInput: (text) => (this.data.text = text) }),
            }),
        );
        return this.shell.element;
    }

    save() {
        return this.data;
    }

    destroy() {
        this.shell?.destroy();
    }
}
```

1. Add it with `additionalPlugins: [{ name: 'note', tool: NoteTool }]`. It appears in the menu of the editor. The
   palette lists only the blocks above.
2. Give the renderer a component for `note`, as [`@ottabase/ottarenderer`](../ottarenderer/README.md) shows. Without
   one, readers see nothing.

`kit` has the fields the other blocks use:

| For                  | Use                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| Text and choices     | `textInput`, `textarea`, `select`, `segment`, `toggle`, `checkbox`, `range`, `stars`, `positionGrid` |
| Pictures             | `mediaInput`: an address, or a pick from the library                                                 |
| Lists people reorder | `sortableList`                                                                                       |
| Buttons              | `button`, `iconButton`, `addButton`, `confirmInline`                                                 |
| Arranging them       | `field`, `row`, `stack`, `sectionLabel`                                                              |

## Fit it to your page

It takes its colours, corners and type from the app's theme. If your article page has another measure, set these on the
element or above it:

| Variable                    | What it sets                                  |
| --------------------------- | --------------------------------------------- |
| `--oe-text`, `--oe-leading` | The size of the words, and their line height  |
| `--oe-flow`, `--oe-section` | The space between blocks, and above a heading |
| `--oe-end`                  | The room under the last block                 |

## Limits

- **Link preview does not load by itself.** It needs a route that fetches whatever address someone types, and the web
  app has none: a Worker cannot tell that a public name leads to a private address. With a route of your own, add
  `{ name: 'linkTool', tool: LinkTool, config: { endpoint } }` to `additionalPlugins`.
- **Markdown does not carry everything.** Columns come one after the other, and a block of your own becomes a comment
  such as `<!-- unknown block: note -->`. Keep the JSON as the original.
- A block inside a column can be text, a heading, a list, a checklist, a table, code, a divider, a picture or a gallery.
