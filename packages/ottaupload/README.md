# @ottabase/ottaupload

This package takes the files people upload, checks and cleans them, keeps them in R2 and gives them back to whoever may
see them. Use it for every file that comes from a person: an avatar, a picture in a post, an attachment. Nothing else in
an app should write such a file to a bucket.

It has two sides: an uploader for the page, and the files service for the Worker.

```tsx
import { FileUploader } from '@ottabase/ottaupload/client';

export function AddPictures({ onAdd }: { onAdd: (url: string) => void }) {
    return (
        <FileUploader
            purpose="media"
            maxFiles={5}
            acceptedFileTypes={['image/*']}
            autoUpload
            onUploadComplete={(files) => files.forEach((file) => file.uploaded && onAdd(file.uploaded.url))}
        />
    );
}
```

The web app is set up for this, and the demo is at `/demo/cloudflare/file-upload`.

## Choose a purpose

Every file has a purpose, which says who may read it, what kinds are allowed and how large it may be. The web app has:

| Purpose       | Who can read it             | What it takes                                | Up to |
| ------------- | --------------------------- | -------------------------------------------- | ----- |
| `media`       | Everyone                    | Pictures, MP4, WebM and PDF                  | 10 MB |
| `attachment`  | Members of the organization | Pictures, PDF, plain text and CSV            | 10 MB |
| `avatar`      | Everyone                    | Pictures. Only through the avatar route      | 5 MB  |
| `brand-asset` | Everyone                    | Pictures, SVG and icons. Only from the admin | 5 MB  |
| `share-image` | Everyone                    | PNG, JPEG and WebP. Only from the admin      | 2 MB  |

Pictures are JPEG, PNG, GIF, WebP and AVIF. Add a purpose of your own in the manifest of your package:

```typescript
import { definePackage } from '@ottabase/kernel';

export const helpdesk = definePackage<CloudflareEnv>({
    key: 'helpdesk',
    name: 'Helpdesk',
    version: '1.0.0',
    files: [
        {
            purpose: 'ticket-file',
            label: 'Files on a ticket',
            audience: 'owner',
            types: ['image/png', 'image/jpeg', 'application/pdf'],
            maxBytes: 5 * 1024 * 1024,
        },
    ],
});
```

| `audience` | Who can read the file                                                               |
| ---------- | ----------------------------------------------------------------------------------- |
| `public`   | Everyone, also without signing in. A cache may keep it                              |
| `members`  | The uploader, everyone in the organization the file belongs to, and platform admins |
| `owner`    | The uploader, the admins of that organization, and platform admins                  |

- `variants: ['thumb', 'card', 'full']` makes smaller WebP copies, 160, 640 and 1600 pixels wide. A copy that comes out
  no smaller than the original, or that no longer fits the storage limit, is not kept: its address gives the original.
- `server: true` means only your own code may store it. `POST /api/files` then refuses the purpose.
- `svg: true` allows SVG, which can carry scripts. Set it only where trusted admins upload.

## Store a file from your own route

Sign-in and permission are your route's job. The service does the rest.

```typescript
import { FilesError } from '@ottabase/ottaupload/server';
import { errorResponse } from '@ottabase/utils/http-errors';
import { files } from '../../ottabase/files'; // the app's files service

export async function addTicketFile(request: Request, env: CloudflareEnv, owner: FileOwner) {
    const file = (await request.formData()).get('file');
    if (!(file instanceof File)) return errorResponse('Choose a file', 400);
    try {
        const stored = await files.put(env, { purpose: 'ticket-file', owner, file });
        return Response.json({ file: stored }, { status: 201 });
    } catch (error) {
        if (error instanceof FilesError) return errorResponse(error.message, error.status, { code: error.code });
        throw error;
    }
}
```

`owner` is `{ appId, userId, organizationId }`. **Take it from the session, never from the request.** For a file that
belongs to the app and not to a person, such as a logo, set `userId` to `null`. Otherwise it disappears when that
person's account is erased.

A package cannot import the app's `files`. Take it as an option of type `Files` from `@ottabase/ottaupload/server`, and
let the app pass it in.

| Method                                               | What it does                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `put(env, { purpose, owner, file, ... })`            | Checks, cleans and stores. Also takes `name`, `title`, `altText`, `caption` and `metadata` |
| `get(env, id)`, `view(env, record)`                  | The record, and the record with its addresses                                              |
| `read(env, request, { id, variant, viewer, token })` | The response that serves a file, after checking who asks                                   |
| `signedUrl(env, id, { variant, ttlSeconds })`        | An address that works without signing in, for an hour by default                           |
| `url(env, key)`, `keyOf(env, url)`                   | From a public key to its address, and back                                                 |
| `update(env, id, fields)`                            | Changes `title`, `altText` or `caption`                                                    |
| `remove(env, id)`                                    | Deletes the file, its copies and its record                                                |
| `removeOwned(env, { appId, userId })`                | Deletes everything one person uploaded                                                     |
| `quarantine(env, id)`, `restore(env, id)`            | Stops serving a file, and starts again                                                     |

`canReadFile`, `canChangeFile` and `canModerateFile` answer the question of who may do what.

## What happens to an upload

1. **The size and the storage limit are checked first.** A file is not read past its limit. Each organization, or each
   person outside one, has 1,024 MB. Change that with `FILES_QUOTA_MB`. The copies made from an image count too. The
   limit also holds for uploads sent at the same moment: the record is written only while the file still fits, so of two
   that do not both fit, one is kept and the other answers 413.
2. **The real type is read from the bytes.** The name and the browser's label do not count.
3. **Metadata such as the place a photo was taken is removed.** The picture itself is not touched, and stays the right
   way up. An AVIF is stored as WebP, because its metadata cannot be cut out.
4. **It is stored** under a new key, `<appId>/<purpose>/<id>.<extension>`. A key is never used twice, so a public file
   can be cached for a year.
5. **The smaller copies are made**, only where they are smaller than the original.
6. **A record is written** to the `media` table. If the upload fails at any other step, what was stored is deleted. A
   smaller copy that cannot be made is left out, and the original takes its place.

Steps 3, for AVIF, and 5 need the `OBCF_IMAGES` binding. Without it an AVIF is refused, and the original is served in
every size.

| Refusal                                      | Status | When                                              |
| -------------------------------------------- | ------ | ------------------------------------------------- |
| `UNKNOWN_PURPOSE`                            | 400    | No such purpose, or one that is `server` only     |
| `PAYLOAD_TOO_LARGE`                          | 413    | Over the limit of the purpose                     |
| `QUOTA_EXCEEDED`                             | 413    | No storage left                                   |
| `UNSUPPORTED_TYPE`                           | 415    | The bytes are of a kind the purpose does not take |
| `IMAGE_UNPROCESSABLE`                        | 422    | The picture is damaged                            |
| `STORAGE_UNAVAILABLE`, `SIGNING_UNAVAILABLE` | 503    | A bucket or `FILES_SIGNING_SECRET` is missing     |

## Show a file

Never store an address. `put()` and the API return a view with fresh ones:

| Field                        | What it is                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------- |
| `url`                        | The original. Public files have an address by key, private ones `/api/files/<id>` |
| `thumbnailUrl`, `previewUrl` | The 160 and 640 pixel copies, or the original                                     |
| `srcSet`                     | For an `<img>`, when a public picture has copies                                  |

In your own record, keep the `id` of a private file. For a public picture in content, keep `storedFileOf(view)` and show
it with `imageSources()`. Both come from [`@ottabase/utils/media`](../utils/README.md#show-a-stored-file).

## Where files are kept

| Bucket            | What it holds                              | How it is read                                     |
| ----------------- | ------------------------------------------ | -------------------------------------------------- |
| `OBCF_R2`         | Files for everyone                         | By key, at `R2_PUBLIC_URL` or `/api/files/public/` |
| `OBCF_R2_PRIVATE` | Files for members and owners               | Only by id, after a check                          |
| `OBCF_R2_VAULT`   | Backups, which are not files in this sense | By no route                                        |

> [!WARNING]
>
> Everything in `OBCF_R2` is public. Never write anything private to it, and never give the other two buckets a public
> address.

The app has one service, `files` in `apps/otta-web/ottabase/files.ts`, made with `createFiles` from the buckets, the
purposes of every package and `mediaFileStore` from [`@ottabase/ottaorm`](../ottaorm/README.md), which writes the
records. [Cloudflare configuration](../../docs/CLOUDFLARE_CONFIGURATION_GUIDE.md) lists the bindings and settings.

A store of your own (`FileStore`) keeps the limit in two places, and its `update` now also gets `privateCopy: true` with
a quarantine or a restore: store it, or leave it out if you do not count such copies. `usedBytes` adds up every original
and every variant, and counts a file that is `ready` and has `privateCopy` twice. `insertWithin(record, limit)` is
optional: it writes the record only while the owner stays within the limit, in one step, and says whether it did.
Without it the service writes the record, looks again and takes it back when the limit is passed. That never stores too
much, but two uploads at the same moment can both be refused.

A record in `media` has:

| Column                                    | What it holds                                      |
| ----------------------------------------- | -------------------------------------------------- |
| `id`, `storageKey`                        | 32 characters, the same as in the key              |
| `appId`, `organizationId`, `userId`       | Whose it is                                        |
| `purpose`, `audience`                     | As declared                                        |
| `mimeType`, `mediaKind`, `extension`      | What it really is                                  |
| `originalName`                            | The name it was uploaded with. It is in no address |
| `title`, `altText`, `caption`             | Words people can change                            |
| `fileSize`, `width`, `height`, `variants` | Its size, and the copies                           |
| `status`                                  | `ready` or `quarantined`                           |
| `privateCopy`                             | A copy is in the private bucket too. Never shown   |
| `metadata`                                | Anything of yours                                  |

## Routes in the web app

| Route                            | Who                     | What it does                                        |
| -------------------------------- | ----------------------- | --------------------------------------------------- |
| `POST /api/files`                | Anyone signed in        | Takes `file`, `purpose`, `title` and `altText`      |
| `GET /api/files/public/<key>`    | Everyone                | Serves a public file                                |
| `GET /api/files/:id`             | Whoever may read it     | Serves a private file. A public one is redirected   |
| `GET /api/files/:id/:variant`    | The same                | Serves a copy: `thumb`, `card` or `full`            |
| `PATCH /api/files/:id`           | The uploader and admins | Changes `title`, `altText` and `caption`            |
| `DELETE /api/files/:id`          | The uploader and admins | Deletes it. 409 for a purpose that is `server` only |
| `POST /api/files/:id/quarantine` | Admins                  | Stops serving it. `DELETE` serves it again          |
| `PUT /api/users/me/avatar`       | The person              | Sets the avatar. `DELETE` removes it                |

A signed address is a `GET` with `?t=`, and works for anyone who has it. A person can upload 60 files a minute
(`OBCF_RATE_LIMITER_UPLOADS`). In production, uploads are refused while that binding is missing. To list files, read
`/api/ottaorm/media`.

## Take a file out of sight

`quarantine()` stops a file at once without deleting it. A public file moves to the private bucket, but copies may still
be in Cloudflare's cache. With `CLOUDFLARE_FILES_ZONE_ID` and `CLOUDFLARE_PURGE_API_TOKEN` set, those are removed too.
Otherwise the answer has `purge: 'manual'` and the `urls` you have to purge by hand, and `files_purge_needed` is logged.
The list names every size the file could have, so some may never have existed.

`restore()` copies the file back and keeps the private copies until it is deleted: a quarantine at the same moment can
then never remove the last copy. A restored file therefore takes its size twice, and the storage limit counts it twice.
If it fails halfway, it hides the file again and throws. Call it or `quarantine()` again after
`files_restore_undo_failed` in the log. On a file that is already `ready` it brings back public copies that are missing.

## The uploader

| Prop                                                      | Default      | What it does                                                                  |
| --------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------- |
| `purpose`                                                 | `media`      | What the file is for                                                          |
| `variant`                                                 | `dropzone`   | `dropzone` or `button`                                                        |
| `maxFiles`                                                | 1            | With 1, choosing again replaces the file                                      |
| `maxFileSize`, `acceptedFileTypes`                        |              | Hints for people, in bytes and types. The server decides                      |
| `autoUpload`                                              | `false`      | Uploads as soon as a file is chosen                                           |
| `uploadEndpoint`                                          | `/api/files` | Another route, which answers with `{ file }`                                  |
| `onUploadComplete(files)`                                 |              | Once for a batch, with the files that made it. The view is in `file.uploaded` |
| `onUploadError(error)`, `onUploadProgress(percent, file)` |              | What went wrong, in the server's words, and how far it is                     |
| `onUpload(files)`                                         |              | Does the upload yourself                                                      |

To build your own, use the hooks:

```tsx
import { useDragAndDrop, useFileUpload } from '@ottabase/ottaupload';

export function DropHere() {
    const upload = useFileUpload({ purpose: 'attachment', maxFiles: 5, autoUpload: true });
    const drop = useDragAndDrop({ onDrop: upload.addFiles, accept: ['image/*'], multiple: true });
    return (
        <div
            onDragEnter={drop.handleDragEnter}
            onDragOver={drop.handleDragOver}
            onDragLeave={drop.handleDragLeave}
            onDrop={drop.handleDrop}
        >
            {upload.files.map((file) => (
                <p key={file.id}>{file.file.name}</p>
            ))}
        </div>
    );
}
```

`useFileUpload` also gives you `uploadAll`, `removeFile`, `clearFiles`, `retryUpload` and `isUploading`. Outside React,
use `uploadFile`:

```typescript
import { uploadFile } from '@ottabase/ottaupload/utils';

const { file: stored } = await uploadFile(file, {
    purpose: 'media',
    onProgress: (percent) => console.log(percent),
});
```

`@ottabase/ottaupload/validation` has `validateFiles`, `validateFileType`, `validateFileSize` and `formatFileSize` for
checks in the page. They trust the browser's label, so they are a courtesy and not a protection.

## Serve files safely

If you serve a stored file from a route of your own, use `servePublicFile(bucket, request, key)` for a public one, or
`applySafeObjectHeaders(headers, filename)` on any other. Only pictures and video open in the browser. Everything else,
PDF included, is downloaded, and nothing in a file can run a script. If you give the public bucket a domain of its own,
the Worker no longer sets those headers, so add them as [Deploy to Cloudflare](../../docs/CLOUDFLARE_DEPLOY.md) shows.
