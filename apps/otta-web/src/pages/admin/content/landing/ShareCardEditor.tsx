// Edit a social image on a live canvas: the exact 1200×630 picture that will be uploaded.

import { SHARE_FIELDS, type ShareCard, type SiteSettings } from '@ottabase/ottalanding';
import { useEffect, useRef, useState } from 'react';
import { FieldsForm, type FieldErrors } from './FieldsForm';
import { cardColor, paintShareCard, type ShareDefaults } from './shareImage';

type ShareCardEditorProps = {
    value: ShareCard | undefined;
    onChange: (next: ShareCard) => void;
    /** The draft site settings: name, logo, theme and brand colour all show in the card. */
    site: SiteSettings;
    defaults: ShareDefaults;
    errors?: FieldErrors;
    /** Prefix of the card's keys within `errors`, e.g. `share.` */
    path?: string;
    /** `split`: picture beside its fields, for wide areas; `stacked` (default) for narrow ones. */
    layout?: 'split' | 'stacked';
};

export function ShareCardEditor({
    value,
    onChange,
    site,
    defaults,
    errors,
    path,
    layout = 'stacked',
}: ShareCardEditorProps) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [warnings, setWarnings] = useState<string[]>([]);
    const heading = value?.heading || defaults.heading;

    const { heading: defaultHeading, subtext: defaultSubtext } = defaults;
    useEffect(() => {
        let current = true;
        // Keep the same array when nothing changed, so a repaint never re-renders in a loop.
        const show = (next: string[]) =>
            current && setWarnings((prev) => (prev.join('|') === next.join('|') ? prev : next));
        if (canvas.current) {
            paintShareCard(canvas.current, value, site, { heading: defaultHeading, subtext: defaultSubtext }).then(
                show,
                () => show(['The picture could not be drawn. Reload the page to try again.']),
            );
        }
        return () => {
            current = false;
        };
    }, [value, site, defaultHeading, defaultSubtext]);

    return (
        <div
            className={
                layout === 'split'
                    ? 'grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_19rem]'
                    : 'flex flex-col gap-6'
            }
        >
            <figure className="flex min-w-0 max-w-2xl flex-col gap-2.5">
                <canvas
                    ref={canvas}
                    width={1200}
                    height={630}
                    role="img"
                    aria-label={`Social image: ${heading}`}
                    className="aspect-[1200/630] w-full rounded-xl border shadow-sm"
                />
                {warnings.map((w) => (
                    <p key={w} role="alert" className="text-sm text-destructive-text">
                        {w}
                    </p>
                ))}
                <figcaption className="text-xs text-muted-foreground">
                    This is the picture itself, 1200 × 630. It is drawn again each time you save.
                </figcaption>
            </figure>
            <div className="min-w-0">
                <FieldsForm
                    fields={SHARE_FIELDS}
                    omit={['image']}
                    value={value ?? {}}
                    onChange={(next) => onChange(next as ShareCard)}
                    errors={errors}
                    path={path}
                    columns={layout === 'split' ? 1 : 2}
                    placeholders={{
                        heading: defaults.heading,
                        subtext: defaults.subtext,
                        color: cardColor(undefined, site),
                    }}
                />
            </div>
        </div>
    );
}
