import { Button, Label, Switch, ToggleGroup, ToggleGroupItem, cn } from '@ottabase/ui';
import { ChevronDown, Moon, RotateCcw, Sun } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { dropCategories, type Scheme } from '../tokens';
import { PART_KEYS, differsFromPreset, presetName, resetToPreset, type Part, type Studio } from '../studio';

/** Light or dark: which one you are editing, and what the preview shows. */
export function SchemeSwitch({ studio, label = 'Editing' }: { studio: Studio; label?: string }) {
    return (
        <ToggleGroup
            type="single"
            value={studio.scheme}
            onValueChange={(value) => value && studio.setScheme(value as Scheme)}
            aria-label={label}
            className="grid w-full grid-cols-2"
        >
            <ToggleGroupItem value="light">
                <Sun className="draw-line" />
                Light
            </ToggleGroupItem>
            <ToggleGroupItem value="dark">
                <Moon className="draw-line" />
                Dark
            </ToggleGroupItem>
        </ToggleGroup>
    );
}

/** A setting that is on or off, with one line saying what that does. */
export function SwitchRow({
    label,
    hint,
    checked,
    onChange,
    disabled,
}: {
    label: string;
    hint?: ReactNode;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
}) {
    const id = useId();
    return (
        <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor={id} className="leading-5">
                    {label}
                </Label>
                {hint && <p className="text-[0.8125rem] leading-snug text-muted-foreground">{hint}</p>}
            </div>
            <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="shrink-0" />
        </div>
    );
}

/** A named group of controls inside a panel. */
export function Group({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
    return (
        <div role="group" aria-label={title} className="flex flex-col gap-3">
            <div className="flex min-h-5 items-baseline justify-between gap-3">
                <span className="text-[0.8125rem] font-medium text-subtle-foreground">{title}</span>
                {aside && <span className="text-[0.8125rem] tabular-nums text-muted-foreground">{aside}</span>}
            </div>
            {children}
        </div>
    );
}

/** The exact values, for the people who want them, folded away for the people who do not. */
export function More({ label, plain, children }: { label: string; plain?: boolean; children: ReactNode }) {
    return (
        <details className={cn('group/more', !plain && 'border-t pt-1')}>
            <summary className="flex h-9 cursor-pointer list-none items-center justify-between rounded-sm text-[0.8125rem] font-medium text-subtle-foreground transition duration-fast ease-theme hover:text-foreground [&::-webkit-details-marker]:hidden">
                {label}
                <ChevronDown className="size-4 text-muted-foreground transition-transform duration-normal ease-theme group-open/more:rotate-180" />
            </summary>
            <div className="flex flex-col gap-3 pb-1 pt-2">{children}</div>
        </details>
    );
}

/** A choice shown as the thing itself, not as a word: a corner, a shadow, a curve. */
export function Tile({
    label,
    chosen,
    onChoose,
    children,
    className,
}: {
    label: string;
    chosen: boolean;
    onChoose: () => void;
    children: ReactNode;
    className?: string;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={chosen}
            onClick={onChoose}
            className={cn(
                'group/tile flex min-w-0 flex-col items-center gap-2 rounded-md border bg-card p-2 text-xs text-muted-foreground transition duration-fast ease-theme hover:border-input hover:text-foreground aria-checked:border-primary aria-checked:text-foreground aria-checked:shadow-[inset_0_0_0_1px_hsl(var(--primary))]',
                className,
            )}
        >
            {children}
            <span className="max-w-full truncate">{label}</span>
        </button>
    );
}

/** Where a part's values come from, and the way back: to the kit it follows, or to the preset it started from. */
export function Origin({ studio, part }: { studio: Studio; part: Part }) {
    const { parent, preset, tokens } = studio;
    const own = PART_KEYS[part].some((key) => tokens[key] !== undefined);
    if (parent && !preset.id) {
        return own ? (
            <Button
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() => studio.edit((current) => dropCategories(current, ...PART_KEYS[part]))}
            >
                <RotateCcw className="draw-line" />
                Follow {parent.name} again
            </Button>
        ) : (
            <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                Follows {parent.name} until you change something here.
            </p>
        );
    }
    if (!preset.id || !differsFromPreset(tokens, preset.id, part)) return null;
    const id = preset.id;
    return (
        <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => studio.edit((current) => resetToPreset(current, id, part))}
        >
            <RotateCcw className="draw-line" />
            Back to {presetName(id)}
        </Button>
    );
}
