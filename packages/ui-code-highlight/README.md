# @ottabase/ui-code-highlight

Shows a block of code with colours, a title and a copy button. Reach for it wherever a page shows code, a command, JSON
or a log.

## Install

Every app made from the `web` template has it. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/ui-code-highlight@workspace:*"
```

Load the styles once, in the app's stylesheet. An app from the template does:

```css
@import '@ottabase/ui-code-highlight/styles.css';
```

The app must use [`@ottabase/ui`](../ui/README.md) and its styles.

## Quick example

```tsx
import { CodeBlock } from '@ottabase/ui-code-highlight';

export const Example = () => (
    <CodeBlock
        language="typescript"
        filename="greet.ts"
        code={"export const greet = (name: string) => 'Hello, ' + name;"}
    />
);
```

It is dark in both themes, like a terminal.

## Point at some lines

Lines can only be marked when they have numbers:

```tsx
import { CodeBlock } from '@ottabase/ui-code-highlight';

export const Marked = ({ code }: { code: string }) => (
    <CodeBlock code={code} language="ts" showLineNumbers lineNumberStart={40} highlightLines="42,45-47" />
);
```

Count as the reader sees it: with `lineNumberStart={40}` the third line is 42.

## Reference

### Props of `CodeBlock`

| Prop                   | Meaning                                               | Default     |
| ---------------------- | ----------------------------------------------------- | ----------- |
| `code`                 | The code                                              | Required    |
| `language`             | See below                                             | `plaintext` |
| `filename`             | The title. Without it, the name of the language       | None        |
| `showLineNumbers`      | Numbers the lines                                     | `false`     |
| `lineNumberStart`      | The number of the first line                          | 1           |
| `highlightLines`       | `'3,5-7'`, `[3, 5, 6, 7]` or `[{ start: 5, end: 7 }]` | None        |
| `maxHeight`            | Such as `20rem`. Then it scrolls                      | None        |
| `wrapLongLines`        | Breaks long lines instead of scrolling sideways       | `false`     |
| `tabSize`              | How wide a tab is                                     | 4           |
| `collapsible`          | Adds a button to fold a long block. It starts open    | `false`     |
| `collapsibleThreshold` | From how many lines on                                | 20          |
| `hideHeader`           | No title and no copy button                           | `false`     |
| `hideCopyButton`       | No copy button                                        | `false`     |
| `className`            | Classes for the block                                 | None        |

### Languages

`javascript` and `typescript` (also `js`, `jsx`, `ts`, `tsx`), `html`, `xml`, `css`, `scss`, `json`, `bash` (also `sh`,
`shell`, `zsh`), `sql`, `python` (`py`), `markdown` (`md`), `ini`, `toml` and `plaintext` (`text`). Any other is shown
without colours. To add one, register it in `packages/ui-code-highlight/src/CodeBlock.tsx`.

### Styles

The colours of the code are variables. Set your own on `:root` and they win:

`--syntax-keyword`, `--syntax-string`, `--syntax-comment`, `--syntax-number`, `--syntax-title`, `--syntax-attr`,
`--syntax-literal`, `--syntax-meta`, `--syntax-tag`, `--syntax-attribute`, `--syntax-addition` and `--syntax-deletion`.

The block's own ground is the scope `terminal` of the
[brand](../brand-engine/README.md#give-one-part-of-a-page-its-own-look).

## Limits

- Colours are worked out in the browser, on each change of `code`. For very long files, show a part.
