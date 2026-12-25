import { Field, FieldDescription, FieldLabel, Textarea, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { MonitorSmartphone, Moon, Sun } from 'lucide-react';
import type { KitDraft } from '../studio';
import { Group, SwitchRow } from './bits';

const SCHEMES = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'Theirs', icon: MonitorSmartphone },
] as const;

/** Which scheme a visitor meets first, what they may change, and the last word in CSS. */
export function BehaviourPanel({ draft, onChange }: { draft: KitDraft; onChange: (patch: Partial<KitDraft>) => void }) {
    return (
        <div className="flex flex-col gap-6">
            <Group title="A first visit opens in">
                <ToggleGroup
                    type="single"
                    value={draft.defaultColorScheme}
                    onValueChange={(value) =>
                        value && onChange({ defaultColorScheme: value as KitDraft['defaultColorScheme'] })
                    }
                    aria-label="A first visit opens in"
                    className="grid w-full grid-cols-3"
                >
                    {SCHEMES.map(({ value, label, icon: Icon }) => (
                        <ToggleGroupItem key={value} value={value}>
                            <Icon className="draw-line" />
                            {label}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                {draft.defaultColorScheme === 'system' && (
                    <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                        Whatever the person’s device is set to.
                    </p>
                )}
            </Group>
            <SwitchRow
                label="Visitors can switch"
                hint="The light and dark switch in the header. Without it everyone gets the scheme above."
                checked={draft.allowDarkModeToggle}
                onChange={(allowDarkModeToggle) => onChange({ allowDarkModeToggle })}
            />
            <SwitchRow
                label="Hide the Ottabase line"
                hint="The footer ends in “built with Ottabase” unless you hide it."
                checked={draft.hideOttabaseBranding}
                onChange={(hideOttabaseBranding) => onChange({ hideOttabaseBranding })}
            />
            <Field>
                <FieldLabel htmlFor="kit-css">Your own CSS</FieldLabel>
                <div data-brand-scope="terminal" className="overflow-hidden rounded-lg">
                    <Textarea
                        id="kit-css"
                        rows={7}
                        value={draft.customCss}
                        spellCheck={false}
                        placeholder={'[data-slot="button"] {\n    text-transform: lowercase;\n}'}
                        onChange={(event) => onChange({ customCss: event.target.value })}
                        className="rounded-lg bg-background font-mono text-[0.8125rem] leading-relaxed"
                    />
                </div>
                <FieldDescription>
                    Goes last, so it wins. The preview does not show it: save to see it.
                </FieldDescription>
            </Field>
        </div>
    );
}
