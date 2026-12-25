/**
 * "Language and region" settings: the locale that drives language plus number and date formats,
 * and the IANA timezone. Options come from Intl (no hand-written zone list) under today's names, labels are shown in
 * the language itself, and today, now and a number are written the chosen way, so the choice shows
 * what it does. Each choice saves itself.
 */
import { LOCALE_REGIONS, SUPPORTED_LANGUAGES } from '../../../ottabase/locale';
import { OttaSelect, type OttaSelectItem } from '@ottabase/ottaselect';
import { Button, Field, FieldError, FieldLabel, PageSection } from '@ottabase/ui';
import { currentTimezoneName } from '@ottabase/utils/timezone';
import { MonitorSmartphone } from 'lucide-react';
import { useMemo } from 'react';
import { SavedMark, type SaveState } from './SavedMark';

export interface LanguageRegionCardProps {
    locale: string;
    timezone: string;
    /** A choice was made: save it. */
    onChange: (field: 'locale' | 'timezone', value: string) => void;
    /** The choice being saved, or just saved: said beside its label. */
    saved?: { field: 'locale' | 'timezone'; state: SaveState };
    /** What the server said no to, beside the field it is about. */
    errors?: Partial<Record<'locale' | 'timezone', string>>;
    disabled?: boolean;
}

interface TimezoneItem extends OttaSelectItem {
    group: string;
}

/** "English (United Kingdom)" spelled in that language. */
function localeLabel(tag: string): string {
    try {
        const [language, region] = tag.split('-');
        const names = new Intl.DisplayNames([tag], { type: 'language' });
        const regions = new Intl.DisplayNames([tag], { type: 'region' });
        const lang = names.of(language) ?? language;
        const reg = region ? (regions.of(region) ?? region) : null;
        const text = reg ? `${lang} (${reg})` : lang;
        return text.charAt(0).toUpperCase() + text.slice(1);
    } catch {
        return tag;
    }
}

function offsetLabel(zone: string, now: Date, locale?: string): { offset: string; time: string } {
    try {
        const parts = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(now);
        const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
        const offset = raw === 'GMT' ? 'UTC+00:00' : raw.replace('GMT', 'UTC');
        const time = new Intl.DateTimeFormat(locale || 'en', { timeZone: zone, timeStyle: 'short' }).format(now);
        return { offset, time };
    } catch {
        return { offset: '', time: '' };
    }
}

/** Every zone Intl knows, grouped by its region prefix, with the current offset and local time, written for `locale`. */
export function buildTimezoneItems(now = new Date(), locale?: string): TimezoneItem[] {
    const known: string[] = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
    const zones = [...new Set([...known.map(currentTimezoneName), 'UTC'])].sort();
    return zones.map((zone) => {
        const [region, ...rest] = zone.split('/');
        const city = rest.join(' / ').replace(/_/g, ' ') || zone;
        const { offset, time } = offsetLabel(zone, now, locale);
        return { id: zone, name: `${city} (${offset}) ${time}`.trim(), group: rest.length ? region : 'Other' };
    });
}

export function buildLocaleItems(): OttaSelectItem[] {
    return SUPPORTED_LANGUAGES.flatMap((language) =>
        LOCALE_REGIONS[language].map((region) => {
            const tag = `${language}-${region}`;
            return { id: tag, name: localeLabel(tag) };
        }),
    );
}

export function LanguageRegionCard({
    locale,
    timezone,
    onChange,
    saved,
    errors = {},
    disabled,
}: LanguageRegionCardProps) {
    const deviceZone = useMemo(() => {
        try {
            return currentTimezoneName(Intl.DateTimeFormat().resolvedOptions().timeZone);
        } catch {
            return 'UTC';
        }
    }, []);
    const localeItems = useMemo(buildLocaleItems, []);
    const timezoneItems = useMemo(() => buildTimezoneItems(new Date(), locale), [locale]);

    const localeValue = useMemo<OttaSelectItem | null>(
        () => (locale ? (localeItems.find((i) => i.id === locale) ?? { id: locale, name: localeLabel(locale) }) : null),
        [locale, localeItems],
    );
    // An account may still hold the old name of its zone
    const zone = currentTimezoneName(timezone);
    const timezoneValue = useMemo<OttaSelectItem | null>(
        () => (zone ? (timezoneItems.find((i) => i.id === zone) ?? { id: zone, name: zone }) : null),
        [zone, timezoneItems],
    );

    const written = useMemo(() => {
        const now = new Date();
        try {
            const tag = locale || undefined;
            const zone = timezone || undefined;
            return [
                {
                    label: 'Today',
                    value: new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeZone: zone }).format(now),
                },
                {
                    label: 'Now',
                    value: new Intl.DateTimeFormat(tag, { timeStyle: 'short', timeZone: zone }).format(now),
                },
                { label: 'A number', value: new Intl.NumberFormat(tag).format(1234567.89) },
            ];
        } catch {
            return [];
        }
    }, [locale, timezone]);

    return (
        <PageSection
            split
            title="Language and region"
            description="The language you read, and how dates, times and numbers are written."
        >
            <div className="flex flex-col gap-6">
                {written.length > 0 && (
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                        {written.map((line) => (
                            <div key={line.label} className="flex min-w-0 flex-col gap-0.5">
                                <dt className="text-[0.8125rem] text-muted-foreground">{line.label}</dt>
                                <dd className="truncate font-heading text-lg font-semibold tabular-nums tracking-[-0.025em]">
                                    {line.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                )}

                <Field className="gap-1.5">
                    <div className="flex h-5 items-center justify-between gap-3">
                        <FieldLabel htmlFor="locale">Language and formats</FieldLabel>
                        <SavedMark state={saved?.field === 'locale' ? saved.state : 'idle'} />
                    </div>
                    <OttaSelect
                        id="locale"
                        mode="single"
                        items={localeItems}
                        value={localeValue}
                        onChange={(v) => onChange('locale', (v as OttaSelectItem | null)?.id ?? '')}
                        placeholder="Choose a language and region"
                        searchable
                        searchPlaceholder="Search languages"
                        disabled={disabled}
                        clearable={false}
                        className="w-full"
                    />
                    {errors.locale && <FieldError>{errors.locale}</FieldError>}
                </Field>

                <Field className="gap-1.5">
                    <div className="flex h-5 items-center justify-between gap-3">
                        <FieldLabel htmlFor="timezone">Time zone</FieldLabel>
                        <SavedMark state={saved?.field === 'timezone' ? saved.state : 'idle'} />
                    </div>
                    <OttaSelect
                        id="timezone"
                        mode="single"
                        items={timezoneItems}
                        groupBy={(item) => (item as TimezoneItem).group}
                        value={timezoneValue}
                        onChange={(v) => onChange('timezone', (v as OttaSelectItem | null)?.id ?? '')}
                        placeholder="Choose a time zone"
                        searchable
                        searchPlaceholder="Search cities"
                        disabled={disabled}
                        clearable={false}
                        className="w-full"
                    />
                    {errors.timezone && <FieldError>{errors.timezone}</FieldError>}
                    {zone !== deviceZone && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="-ml-3 mt-0.5 !w-fit text-muted-foreground"
                            disabled={disabled}
                            onClick={() => onChange('timezone', deviceZone)}
                        >
                            <MonitorSmartphone className="draw-line" />
                            Use {deviceZone.split('/').pop()?.replace(/_/g, ' ')}, like this device
                        </Button>
                    )}
                </Field>
            </div>
        </PageSection>
    );
}
