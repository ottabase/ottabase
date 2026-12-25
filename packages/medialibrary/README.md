# @ottabase/medialibrary

This package shows stored media: a preview for any kind of file, and a full-screen viewer that people swipe, zoom and
click through. Use it for a gallery, for the pictures of a post, or to present what is in the `media` table.

Storing files is the work of [`@ottabase/ottaupload`](../ottaupload/README.md). The web app has a finished media library
at `/admin/content/media`, and a demo at `/demo/medialibrary`.

```tsx
import { MediaLightboxProvider } from '@ottabase/medialibrary/react';
import { OttaRenderer, type RendererData } from '@ottabase/ottarenderer';

export function PostContent({ content }: { content: RendererData }) {
    return (
        <MediaLightboxProvider variant="immersive">
            <OttaRenderer data={content} />
        </MediaLightboxProvider>
    );
}
```

Every picture and film of the post now opens in the viewer, one after the other.

| Import                         | What it holds                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `@ottabase/medialibrary`       | Helpers and types. No React, so a Worker can use it                               |
| `@ottabase/medialibrary/react` | The previews and the viewer. Needs `react`, `react-dom` and `@tabler/icons-react` |

## Show the viewer around your content

| Prop                                 | Default   | What it does                                                                                            |
| ------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------- |
| `variant`                            | `default` | `immersive` for readers: black, with controls that fade. `default` for admins, with details at the side |
| `loop`                               | `true`    | Goes from the last item to the first                                                                    |
| `showMetadata`                       | `true`    | Shows the details in the `default` variant                                                              |
| `syncWithUrl`                        | `false`   | Puts the open item in the address, as `?mgi=`, so people can share it. Back closes the viewer           |
| `zIndex`                             | 100       | Where it stacks                                                                                         |
| `onOpen(item, index)`                |           | It opened                                                                                               |
| `onNavigate(item, index, direction)` |           | Another item came: `previous`, `next` or `jump`                                                         |
| `onClose()`                          |           | It closed                                                                                               |

For another name in the address, use `syncWithUrl={{ paramName: 'photo' }}`.

To put something of your own in the viewer, register it below the provider:

```tsx
import { useMediaLightboxRegistration } from '@ottabase/medialibrary/react';

export function Photo({ id, url, alt }: { id: string; url: string; alt: string }) {
    const { open, isEnabled } = useMediaLightboxRegistration(id, { id, url, altText: alt, mediaKind: 'image' });
    return (
        <button type="button" onClick={open} disabled={!isEnabled}>
            <img src={url} alt={alt} />
        </button>
    );
}
```

Without a provider `isEnabled` is `false`, and `open` does nothing.

If you hold the list and the open item yourself, use `MediaLightbox` or `MediaImmersiveLightbox` directly. They take
`items`, `activeIndex`, `isOpen`, `onClose`, `onPrevious`, `onNext` and `onSelectIndex`.

## Show one file

```tsx
import { MediaPreview } from '@ottabase/medialibrary/react';

<MediaPreview item={item} mode="tile" />;
```

`item` is a row from `/api/ottaorm/media`, which comes with its addresses.

| `mode`                  | For                                                  |
| ----------------------- | ---------------------------------------------------- |
| `tile`                  | A grid. A film plays without sound under the pointer |
| `thumb`                 | A small square in a list                             |
| `detail`                | One file on its page                                 |
| `lightbox`, `immersive` | Inside the viewer, where a picture can be zoomed     |

- `fit` is `cover` or `contain`, and `sizes` tells the browser how wide a picture will be.
- Pictures load when they come into view, and keep their place while they load.
- A film without a still shows its first frame.
- A PDF or another document shows as a sheet with its extension. It cannot be shown in the page, because the app serves
  documents as downloads. The viewer has a download button.

`ZoomableImage` is the zoom alone: `<ZoomableImage src={url} alt={alt} />`.

## Let someone pick a file

The web app has a picker for the whole window. Ask for it with an event, and wait for the answer:

```typescript
import type { MediaSelectionPayload } from '@ottabase/medialibrary';

function onPicked(event: Event) {
    const { media, field } = (event as CustomEvent<{ media: MediaSelectionPayload; field?: string }>).detail;
    if (field === 'cover' && media.file) saveCover(media.file);
}

window.addEventListener('media-library-selected-item', onPicked);
window.dispatchEvent(new CustomEvent('media-library-open', { detail: { acceptKinds: ['image'], field: 'cover' } }));
```

`field` comes back as you sent it, so several fields on one page can tell their answers apart. With `multiselect: true`
you get one event for each file.

**Store `media.file`, never `media.url`.** Addresses can change. `file` is `null` for a private file, which cannot go
into public content. To show it later, use `imageSources` from
[`@ottabase/utils/media`](../utils/README.md#show-a-stored-file).

In a picker of your own, `toMediaSelectionPayload(item)` makes this answer from a row.

## Helpers

| Function                                                               | What it gives you                                           |
| ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| `getMediaKindFromMimeType(type, name)`                                 | `image`, `video`, `audio`, `document`, `archive` or `other` |
| `isImageMedia`, `isVideoMedia`, `isAudioMedia`, `isDocumentMedia`      | Whether a row is of that kind                               |
| `isPreviewableMedia(item)`                                             | Whether there is anything to show                           |
| `getMediaDisplayTitle(item)`                                           | Its title, or else its file name                            |
| `formatMediaFileSize(bytes)`                                           | "1.4 MB"                                                    |
| `toMediaViewerItem(item)`                                              | A row as an item for the viewer                             |
| `createMediaLightboxState`, `getAdjacentMediaIndex`, `clampMediaIndex` | The next and previous item, for a viewer of your own        |

The types are `MediaLibraryItemLike` for a row, `MediaViewerItem` for the viewer and `MediaSelectionPayload` for a pick.

## How people use the viewer

- **Keys:** arrows go to the previous and next item, and Escape closes. Focus stays inside, and returns to where it was.
- **Touch and mouse:** in the `immersive` variant, drag sideways to go on.
- **Zoom:** scroll, pinch, click or double tap, up to five times. Drag to move a zoomed picture.
- **Full screen and download** have a button each.
- **Less motion:** when the person or the brand asks for it, nothing slides.
