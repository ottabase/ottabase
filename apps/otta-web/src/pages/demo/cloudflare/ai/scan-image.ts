import { OTTAAI_CONFIG } from '@/ottabase/config';

/** `/api/ai/vision`'s per-image budget (`features.ottaai.images`), so an oversized photo fails here. */
const MAX_IMAGE_BYTES = OTTAAI_CONFIG.images.maxBytes;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
/**
 * Longest edge sent to the model. Vision models downscale large images anyway (to roughly
 * 1.5 to 2k px), so sending a 12 MP phone photo only spends upload time, Worker memory and input
 * tokens on pixels the model never sees.
 */
const MAX_IMAGE_EDGE = 2048;
/** A file already under this size and edge length is sent untouched. */
const PASSTHROUGH_BYTES = 1.5 * 1024 * 1024;

export interface AttachedImage {
    name: string;
    mimeType: string;
    /** Base64 without the `data:` prefix: the shape the route expects. */
    data: string;
    previewUrl: string;
}

function readAsDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read that file'));
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(blob);
    });
}

/**
 * Downscale and re-encode a photo in the browser before upload.
 *
 * GIFs are sent as-is (re-encoding drops animation, and they are rarely large). Anything else
 * over {@link MAX_IMAGE_EDGE} or {@link PASSTHROUGH_BYTES} becomes a JPEG at that edge, which
 * typically turns a 4 to 8 MB phone photo into a few hundred KB.
 */
async function prepareImage(file: File): Promise<{ blob: Blob; mimeType: string }> {
    if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') {
        return { blob: file, mimeType: file.type };
    }
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= PASSTHROUGH_BYTES) {
        bitmap.close();
        return { blob: file, mimeType: file.type };
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ? { blob, mimeType: 'image/jpeg' } : { blob: file, mimeType: file.type };
}

export async function readImage(file: File): Promise<AttachedImage> {
    if (!IMAGE_TYPES.includes(file.type)) throw new Error('Use a JPEG, PNG, GIF or WebP image.');
    const { blob, mimeType } = await prepareImage(file);
    if (blob.size > MAX_IMAGE_BYTES) {
        throw new Error(
            `Images may be up to ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB, after they are made smaller.`,
        );
    }
    const dataUrl = await readAsDataUrl(blob);
    return { name: file.name, mimeType, data: dataUrl.slice(dataUrl.indexOf(',') + 1), previewUrl: dataUrl };
}
