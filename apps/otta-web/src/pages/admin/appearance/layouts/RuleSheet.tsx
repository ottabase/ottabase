import { deepMerge, type ResolvedBrandTheme } from '@ottabase/brand-engine';
import { isValidPathPattern } from '@ottabase/ottalayout';
import {
    Button,
    ConfirmDialog,
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    NumberInput,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Textarea,
    cn,
    ChoiceTile,
    ChoiceTiles,
} from '@ottabase/ui';
import { useMemo, useState } from 'react';
import type { BrandKitItem, LayoutMappingItem } from '../brand/brandApi';
import { KitScope } from '../brand/KitScope';
import { More } from '../brand/panels/bits';
import { cssColor, type Scheme } from '../brand/tokens';
import { FrameDrawing } from './FrameDrawing';
import { sayFrame, type Frame } from './frame';
import { sayCover } from './routes';
import { Trash2 } from 'lucide-react';

const EXAMPLE = '{\n    "colors": {\n        "primary": "220 90% 56%"\n    }\n}';

/** The JSON of a rule's own changes, or what is wrong with it. */
function readChanges(text: string): { value: Record<string, unknown> | null; problem: string | null } {
    if (!text.trim()) return { value: null, problem: null };
    try {
        const value = JSON.parse(text) as unknown;
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return { value: null, problem: 'This has to be an object: { "colors": { … } }.' };
        }
        return { value: Object.keys(value).length ? (value as Record<string, unknown>) : null, problem: null };
    } catch {
        return { value: null, problem: 'This is not valid JSON. Look for a missing comma or quote.' };
    }
}

export const changeTheme = (theme: ResolvedBrandTheme, changes: Record<string, unknown> | null) =>
    changes
        ? (deepMerge(theme as unknown as Record<string, unknown>, changes) as unknown as ResolvedBrandTheme)
        : theme;

/** One rule, with the page it makes drawn above it. It goes back to the list; the list is what gets saved. */
export function RuleSheet({
    rule,
    isNew,
    frames,
    kits,
    looks,
    scheme,
    onClose,
    onKeep,
    onRemove,
}: {
    rule: LayoutMappingItem;
    isNew: boolean;
    frames: Frame[];
    kits: BrandKitItem[];
    looks: Map<string, ResolvedBrandTheme>;
    scheme: Scheme;
    onClose: () => void;
    onKeep: (rule: LayoutMappingItem) => void;
    onRemove: () => void;
}) {
    const [draft, setDraft] = useState(rule);
    const [json, setJson] = useState(rule.tokenOverridesJson ?? '');
    const [asking, setAsking] = useState(false);
    const set = (change: Partial<LayoutMappingItem>) => setDraft((now) => ({ ...now, ...change }));

    const pattern = draft.pathPattern.trim();
    const broken = pattern !== '' && !isValidPathPattern(pattern);
    const changes = useMemo(() => readChanges(json), [json]);
    const frame = frames.find((item) => item.id === draft.layoutTemplateId);
    const look = looks.get(draft.brandKitId) ?? looks.values().next().value;
    const ready = pattern !== '' && !broken && !changes.problem && Boolean(frame) && Boolean(draft.brandKitId);

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="max-sm:w-[calc(100%-1rem)]">
                <form
                    className="flex min-h-full flex-col gap-7"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!ready) return;
                        onKeep({
                            ...draft,
                            pathPattern: pattern.startsWith('/') ? pattern : `/${pattern}`,
                            tokenOverridesJson: changes.value ? json.trim() : null,
                        });
                    }}
                >
                    <SheetHeader>
                        <SheetTitle>{isNew ? 'New rule' : 'Rule'}</SheetTitle>
                        <SheetDescription>
                            Pages at this address get this frame and this kit, once you save the rules.
                        </SheetDescription>
                    </SheetHeader>
                    {frame && look && (
                        <KitScope theme={changeTheme(look, changes.value)} scheme={scheme} className="rounded-lg">
                            <FrameDrawing config={frame.config} scrolls />
                        </KitScope>
                    )}

                    <Field data-invalid={broken || undefined}>
                        <FieldLabel htmlFor="rule-address">Address</FieldLabel>
                        <Input
                            id="rule-address"
                            value={draft.pathPattern}
                            onChange={(event) => set({ pathPattern: event.target.value })}
                            // An address without its slash matches nothing, so it gets one
                            onBlur={() =>
                                pattern && set({ pathPattern: pattern.startsWith('/') ? pattern : `/${pattern}` })
                            }
                            placeholder="/blog/**"
                            spellCheck={false}
                            autoCapitalize="none"
                            autoFocus={isNew}
                            aria-invalid={broken || undefined}
                            className="font-mono"
                        />
                        {broken ? (
                            <FieldError>This address cannot be read. Use letters, slashes and stars.</FieldError>
                        ) : (
                            <FieldDescription>{sayCover(draft.pathPattern)}</FieldDescription>
                        )}
                    </Field>

                    <div className="flex flex-col gap-2.5">
                        <span id="rule-frame" className="text-sm font-medium">
                            Frame
                        </span>
                        <ChoiceTiles
                            aria-labelledby="rule-frame"
                            className="grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4"
                            value={draft.layoutTemplateId}
                            onValueChange={(layoutTemplateId) => set({ layoutTemplateId })}
                        >
                            {frames.map((item) => (
                                <ChoiceTile
                                    key={item.id}
                                    value={item.id}
                                    aria-label={`${item.name}. ${sayFrame(item.config)}`}
                                    picture={
                                        <FrameDrawing
                                            config={item.config}
                                            className="pointer-events-none rounded-none border-0"
                                        />
                                    }
                                    title={item.name}
                                />
                            ))}
                        </ChoiceTiles>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_9rem]">
                        <Field>
                            <FieldLabel htmlFor="rule-kit">Brand kit</FieldLabel>
                            <Select value={draft.brandKitId} onValueChange={(brandKitId) => set({ brandKitId })}>
                                <SelectTrigger id="rule-kit">
                                    <SelectValue placeholder="Choose a kit" />
                                </SelectTrigger>
                                <SelectContent>
                                    {kits.map((kit) => (
                                        <SelectItem key={kit.id} value={kit.id}>
                                            <span className="flex items-center gap-2.5">
                                                <span
                                                    className="size-3 rounded-full"
                                                    style={{
                                                        backgroundColor: cssColor(looks.get(kit.id)?.colors.primary),
                                                    }}
                                                />
                                                {kit.name}
                                            </span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="rule-priority">Priority</FieldLabel>
                            <NumberInput
                                id="rule-priority"
                                value={draft.priority ?? 0}
                                onChange={(value) => set({ priority: value ?? 0 })}
                                decimalScale={0}
                            />
                        </Field>
                        <p className="-mt-2 text-[0.8125rem] leading-snug text-muted-foreground sm:col-span-2">
                            When two rules match a page the higher priority wins. Give a rule for a few pages a higher
                            number than the one for every page.
                        </p>
                    </div>

                    <More label="Change the kit on these pages only">
                        <Textarea
                            aria-label="Changes to the kit, as JSON"
                            aria-invalid={Boolean(changes.problem) || undefined}
                            data-brand-scope="terminal"
                            rows={7}
                            value={json}
                            onChange={(event) => setJson(event.target.value)}
                            placeholder={EXAMPLE}
                            spellCheck={false}
                            className="bg-background font-mono text-[0.8125rem] leading-relaxed text-foreground"
                        />
                        <p
                            className={cn(
                                'text-[0.8125rem] leading-snug',
                                changes.problem ? 'text-destructive-text' : 'text-muted-foreground',
                            )}
                        >
                            {changes.problem ??
                                'Laid over the kit, in the light and in the dark. Colours are hue, strength and lightness.'}
                        </p>
                    </More>

                    <SheetFooter>
                        {!isNew && (
                            <Button
                                type="button"
                                variant="ghost"
                                className="mr-auto text-destructive-text hover:text-destructive-text"
                                onClick={() => setAsking(true)}
                            >
                                <Trash2 className="draw-line" />
                                Delete
                            </Button>
                        )}
                        <Button type="button" variant="ghost" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={!ready}>
                            {isNew ? 'Create rule' : 'Done'}
                        </Button>
                    </SheetFooter>
                </form>

                <ConfirmDialog
                    open={asking}
                    onOpenChange={setAsking}
                    title={`Delete the rule for ${rule.pathPattern || 'this address'}?`}
                    description="Its pages go to the next rule that matches. It happens when you save."
                    tone="destructive"
                    primaryActionText="Delete"
                    secondaryActionText="Cancel"
                    onConfirm={onRemove}
                />
            </SheetContent>
        </Sheet>
    );
}
