import { PRESET_THEMES } from '@ottabase/brand-engine';
import { ChoiceTile, ChoiceTiles } from '@ottabase/ui';
import { GitBranch } from 'lucide-react';
import { useMemo } from 'react';
import { KitPoster } from '../KitPoster';
import { expandPresetPreservingCursors, type ApiPresetShape } from '../presetUtils';
import { presetName, type Studio } from '../studio';
import { themeOf, type Tokens } from '../tokens';

/**
 * Ten places to start, each as a poster painted with itself. Resting on one shows it in the preview; choosing it
 * replaces colour, type, shape and motion, and keeps the cursors a person picked.
 */
export function PresetPanel({
    studio,
    onChoose,
    onFollowParent,
}: {
    studio: Studio;
    onChoose: (presetId: string, tokens: Tokens) => void;
    onFollowParent: () => void;
}) {
    const { scheme, parent, preset } = studio;
    const posters = useMemo(
        () =>
            PRESET_THEMES.map((item) => {
                const tokens = expandPresetPreservingCursors(item as ApiPresetShape, '{}') as Tokens;
                return { id: item.name, tokens, theme: themeOf(tokens, scheme, item.name) };
            }),
        [scheme],
    );
    const following = Boolean(parent) && !preset.id;
    const choose = (id: string) => {
        const poster = posters.find((item) => item.id === id);
        if (poster) onChoose(id, poster.tokens);
    };

    return (
        <div className="flex flex-col gap-4">
            <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                Rest on one to try it on. Choosing it replaces colour, type, shape and motion.
            </p>
            {parent && (
                <button
                    type="button"
                    aria-pressed={following}
                    onClick={onFollowParent}
                    className="flex items-center gap-3 rounded-lg border bg-card px-3.5 py-3 text-left transition duration-fast ease-theme hover:border-input aria-pressed:border-primary aria-pressed:shadow-[inset_0_0_0_1px_hsl(var(--primary))]"
                >
                    <GitBranch className="draw-line size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">Follow {parent.name}</span>
                        <span className="text-[0.8125rem] text-muted-foreground">Change only what should differ.</span>
                    </span>
                </button>
            )}
            <ChoiceTiles
                aria-label="Starting point"
                className="grid-cols-2 gap-x-3 gap-y-4 @sm:grid-cols-3 @lg:grid-cols-4"
                value={preset.id ?? ''}
                onPointerLeave={() => studio.tryOn(null)}
                manual
                onValueChange={choose}
            >
                {posters.map(({ id, tokens, theme }) => (
                    <ChoiceTile
                        key={id}
                        value={id}
                        onPointerEnter={(event) => event.pointerType === 'mouse' && studio.tryOn(tokens)}
                        onFocus={(event) => event.currentTarget.matches(':focus-visible') && studio.tryOn(tokens)}
                        onBlur={() => studio.tryOn(null)}
                        picture={<KitPoster theme={theme} scheme={scheme} className="w-full rounded-none" />}
                        title={
                            <>
                                {presetName(id)}
                                {preset.id === id && preset.changed && (
                                    <span className="font-normal text-muted-foreground">, changed</span>
                                )}
                            </>
                        }
                    />
                ))}
            </ChoiceTiles>
        </div>
    );
}
