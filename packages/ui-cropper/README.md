# @ottabase/ui-cropper

Lets somebody choose a picture and pick the part they want, as on a phone: the frame stands still, and the photo moves,
turns and grows behind it. Reach for it before an upload, for an avatar, a cover or a product photo.

It is plain JavaScript, about 8 KB compressed, so it works with or without React.

## Install

Every app made from the `web` template has it. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/ui-cropper@workspace:*"
```

## Quick example

```typescript
import { Cropper } from '@ottabase/ui-cropper';
import '@ottabase/ui-cropper/styles.css';

const cropper = new Cropper(document.getElementById('avatar')!, {
    shape: 'circle',
    aspectPresets: false,
    maxOutput: 512,
});

const picture = await cropper.getBlob('image/png');
cropper.destroy();
```

Until there is a photo, the stage asks for one: click it, or drop a file. `getBlob` gives you the part in the frame,
ready to [upload](../ottaupload/README.md). It throws when there is no photo.

Give it an empty container without a border or padding. It draws the stage and the buttons itself.

## Use it in React

```tsx
import { Cropper } from '@ottabase/ui-cropper';
import '@ottabase/ui-cropper/styles.css';
import { useEffect, useRef, useState } from 'react';

export function CoverCropper({ onDone }: { onDone: (picture: Blob) => void }) {
    const stage = useRef<HTMLDivElement>(null);
    const cropper = useRef<Cropper | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        cropper.current = new Cropper(stage.current!, {
            aspectRatio: 16 / 9,
            onImageLoad: () => setReady(true),
        });
        return () => cropper.current?.destroy();
    }, []);

    const save = async () => onDone(await cropper.current!.getBlob());
    return (
        <>
            <div ref={stage} />
            <button disabled={!ready} onClick={save}>
                Use this picture
            </button>
        </>
    );
}
```

## Start with a picture

`cropper.loadFromUrl(url)` shows one that you have, and `cropper.loadFromFile(file)` one from your own file field. A
picture from another site must allow it with CORS headers, or `getBlob` cannot read it.

## Warn about a small picture

`getState().output` is the size that `getBlob` will give, before `maxOutput`:

```typescript
import { Cropper } from '@ottabase/ui-cropper';

new Cropper(document.getElementById('cover')!, {
    aspectRatio: 16 / 9,
    onChange: ({ output }) => {
        document.getElementById('hint')!.hidden = output.width >= 1200;
    },
});
```

## Reference

### Options

| Option               | Meaning                                                                | Default                 |
| -------------------- | ---------------------------------------------------------------------- | ----------------------- |
| `aspectRatio`        | Width divided by height, or `null` for a frame that people can reshape | 1                       |
| `shape`              | `rect` or `circle`                                                     | `rect`                  |
| `aspectPresets`      | Buttons for the shape, `{ label, value }`. `false` hides them          | Free, 1:1, 4:3 and 16:9 |
| `accept`             | Which files the picker offers                                          | `image/*`               |
| `height`             | The height of the stage. The width follows the container               | 360                     |
| `maxZoom`            | How far beyond filling the frame                                       | 4                       |
| `maxOutput`          | The longest side of the result, in pixels                              | 4096                    |
| `straighten`         | Shows a dial to turn the photo by up to 45 degrees                     | `false`                 |
| `transitions`        | Moves smoothly on a button. A drag is always direct                    | `true`                  |
| `transitionDuration` | How long that takes, in milliseconds                                   | 240                     |
| `onImageLoad(state)` | A photo is there                                                       | None                    |
| `onChange(state)`    | Anything changed                                                       | None                    |
| `onError(message)`   | A file was refused or could not be read. You can show the message      | None                    |

### Methods

| Method                                                          | Does                                                                                             |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `getBlob(type, quality)`                                        | The result. JPEG at 0.92 if you say nothing, PNG for a circle                                    |
| `getState()`                                                    | `hasImage`, `zoom`, `rotation`, `straighten`, `flipX`, `flipY`, `aspectRatio`, `output`, `dirty` |
| `hasImage()`                                                    | Whether there is a photo                                                                         |
| `setZoom(zoom)`, `getZoom()`, `zoomIn()`, `zoomOut()`           | 1 fills the frame                                                                                |
| `rotate(degrees)`, `setStraighten(degrees)`                     | Turns to the right, 90 if you say nothing                                                        |
| `flipHorizontal()`, `flipVertical()`                            | Mirrors                                                                                          |
| `setAspectRatio(ratio)`, `setShape(shape)`, `setHeight(pixels)` | Changes the frame                                                                                |
| `reset()`                                                       | Back to how the photo was when it loaded                                                         |
| `destroy()`                                                     | Removes everything                                                                               |

### Keys and gestures

| Input                                           | Does                                      |
| ----------------------------------------------- | ----------------------------------------- |
| Drag, or the arrow keys, Shift for bigger steps | Moves the photo                           |
| Pinch, wheel, slider, `+` and `-`               | Zooms                                     |
| `R`, Shift and `R`                              | Turns right, left                         |
| `0`, or a double-click                          | Resets                                    |
| The handles of a free frame                     | Reshape it. It then fills the stage again |

The frame is never left with an empty edge, whatever people do.

### Styles

The colours come from the [brand](../brand-engine/README.md). Change them on `.ottacropper`: `--cr-stage`, `--cr-dim`,
`--cr-frame`, `--cr-grid`, `--cr-handle`, `--cr-radius`, `--cr-btn-size` and `--cr-tick`. Each part has a `data-slot`:
`cropper`, `cropper-stage`, `cropper-frame`, `cropper-empty`, `cropper-dial` and `cropper-toolbar`.

### Geometry

For a cropper of your own, `fitRect`, `coverScale`, `clampView` and `toImage` are the calculations without the screen.

## Limits

- It opens what the browser can open. A photo in HEIC works in Safari only.
- A moving GIF becomes one still picture.
