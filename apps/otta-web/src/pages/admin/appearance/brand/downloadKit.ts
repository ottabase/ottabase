import { toast } from 'sonner';
import type { BrandKitItem } from './brandApi';
import type { Logos } from './panels/ArtworkPanel';
import type { KitDraft } from './studio';

/** Hand over the whole kit as a JSON file, edits included: `ottabase_<name>_<app>_<date>.json`. */
export function downloadKit(kit: BrandKitItem, draft: KitDraft, logos: Logos) {
    const name =
        (draft.name || draft.brandName || kit.name || 'brand-kit')
            .replace(/[^a-zA-Z0-9-_]/g, '_')
            .replace(/_+/g, '_')
            .replace(/^_|_$/g, '') || 'brand-kit';
    const now = new Date().toISOString();
    const file = {
        meta: { exportedAt: now, version: 'ottabase-brand-kit-v1' },
        ...kit,
        ...draft,
        ...logos,
        name: draft.name || kit.name,
        brandName: draft.brandName || kit.brandName,
        tokensJson: draft.tokensJson.trim() || kit.tokensJson,
    };
    const address = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = address;
    link.download = `ottabase_${name}_${kit.appId ?? 'default'}_${now.slice(0, 10).replace(/-/g, '')}.json`;
    link.click();
    URL.revokeObjectURL(address);
    toast.success('Kit downloaded');
}
