import { APP_META } from '@/ottabase/config';
import {
    Field,
    FieldDescription,
    FieldLabel,
    Input,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@ottabase/ui';
import type { BrandKitItem } from '../brandApi';
import type { KitDraft } from '../studio';

const NONE = 'none';

/** What the kit is called, what the brand is called, and which kit it follows. */
export function IdentityPanel({
    draft,
    onChange,
    kits,
    kitId,
    nameLocked,
}: {
    draft: KitDraft;
    onChange: (patch: Partial<KitDraft>) => void;
    kits: BrandKitItem[];
    /** Left out while the kit is new. */
    kitId?: string;
    nameLocked: boolean;
}) {
    const parents = kits.filter((kit) => kit.id !== kitId);
    return (
        <div className="flex flex-col gap-5">
            <Field>
                <FieldLabel htmlFor="kit-name">Kit name</FieldLabel>
                <Input
                    id="kit-name"
                    value={draft.name}
                    disabled={nameLocked}
                    placeholder="Acme, winter"
                    onChange={(event) => onChange({ name: event.target.value })}
                />
                <FieldDescription>
                    {nameLocked ? 'The system’s own kit keeps its name.' : 'Only your team sees it.'}
                </FieldDescription>
            </Field>
            <Field>
                <FieldLabel htmlFor="brand-name">Brand name</FieldLabel>
                <Input
                    id="brand-name"
                    value={draft.brandName}
                    placeholder={APP_META.appName}
                    onChange={(event) => onChange({ brandName: event.target.value })}
                />
                <FieldDescription>
                    {' '}
                    In the header, the footer, the browser tab, on the sign-in pages and in every mail. Empty, the app
                    keeps the name in its config.
                </FieldDescription>
            </Field>
            <Field>
                <FieldLabel htmlFor="brand-tagline">Tagline</FieldLabel>
                <Input
                    id="brand-tagline"
                    value={draft.tagline}
                    placeholder="Bread that was dough this morning"
                    onChange={(event) => onChange({ tagline: event.target.value })}
                />
                <FieldDescription>
                    Under the name in the footer, beside it on the sign-in pages, and in link previews.
                </FieldDescription>
            </Field>
            {parents.length > 0 && (
                <Field>
                    <FieldLabel htmlFor="brand-parent">Follows</FieldLabel>
                    <Select
                        value={draft.parentBrandKitId ?? NONE}
                        onValueChange={(value) => onChange({ parentBrandKitId: value === NONE ? null : value })}
                    >
                        <SelectTrigger id="brand-parent">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={NONE}>Nothing, it stands alone</SelectItem>
                            {parents.map((kit) => (
                                <SelectItem key={kit.id} value={kit.id}>
                                    {kit.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <FieldDescription>
                        {draft.parentBrandKitId && draft.themePresetId
                            ? 'This kit has a starting point of its own, which wins over the kit it follows. Choose “Follow” under Starting point to use the other’s look.'
                            : 'It takes every colour, face and shape from that kit until you change them here.'}
                    </FieldDescription>
                </Field>
            )}
        </div>
    );
}
