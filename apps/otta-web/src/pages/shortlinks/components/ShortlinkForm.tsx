import { api, isApiError } from '@/lib/api';
import { ShortlinkTypes } from '@ottabase/shortlinks';
import {
    Alert,
    AlertDescription,
    Button,
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
    InputGroupText,
    NumberInput,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Switch,
} from '@ottabase/ui';
import { formatShortDateTime } from '@ottabase/utils/timezone';
import { Dices } from 'lucide-react';
import { useId, useState } from 'react';
import {
    draftErrors,
    randomCode,
    toDraft,
    toPayload,
    withoutScheme,
    type LinkDraft,
    type ShortlinkRow,
} from '../links';

const KINDS: Record<string, string> = {
    [ShortlinkTypes.REDIRECT]: 'Redirect',
    [ShortlinkTypes.TRACKING]: 'Tracking',
    [ShortlinkTypes.INTERNAL]: 'Internal',
    [ShortlinkTypes.EXTERNAL]: 'External',
};

interface FieldsProps {
    draft: LinkDraft;
    onChange: (change: Partial<LinkDraft>) => void;
    /** What comes before the ending: "https://go.example.com/". */
    base: string;
    disabled?: boolean;
    /** Shown under the ending; the destination has its own field above, or below in the form. */
    endingError?: string | null;
    endingHint?: string;
}

/** Everything about a link except where it goes: its ending, how long it lasts, and what is shown on the way. */
export function ShortlinkFields({ draft, onChange, base, disabled, endingError, endingHint }: FieldsProps) {
    const id = useId();
    const at = draft.expiryDate ? new Date(`${draft.expiryDate}Z`) : null;
    const local = at && !Number.isNaN(at.getTime()) ? formatShortDateTime(at) : null;

    return (
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            <Field className="sm:col-span-2" data-invalid={!!endingError || undefined}>
                <FieldLabel htmlFor={`${id}-ending`}>Ending</FieldLabel>
                <div className="flex gap-2">
                    <InputGroup className="min-w-0 flex-1">
                        <InputGroupAddon className="min-w-0 max-w-[55%]">
                            <InputGroupText className="min-w-0 font-mono text-[0.8125rem]">
                                <span className="truncate">{withoutScheme(base)}</span>
                            </InputGroupText>
                        </InputGroupAddon>
                        <InputGroupInput
                            id={`${id}-ending`}
                            className="pl-0! font-mono text-[0.8125rem]"
                            value={draft.shortCode}
                            onChange={(event) => onChange({ shortCode: event.target.value })}
                            maxLength={50}
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            disabled={disabled}
                            aria-invalid={!!endingError || undefined}
                            aria-describedby={`${id}-ending-help`}
                        />
                    </InputGroup>
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label="Make up an ending"
                        onClick={() => onChange({ shortCode: randomCode() })}
                        disabled={disabled}
                    >
                        <Dices className="draw-line" />
                    </Button>
                </div>
                {endingError ? (
                    <FieldError id={`${id}-ending-help`}>{endingError}</FieldError>
                ) : (
                    <FieldDescription id={`${id}-ending-help`}>
                        {endingHint ?? 'The old ending stops working as soon as you save a new one.'}
                    </FieldDescription>
                )}
            </Field>

            <Field>
                <FieldLabel htmlFor={`${id}-expiry`}>Stops working, in UTC</FieldLabel>
                <Input
                    id={`${id}-expiry`}
                    type="datetime-local"
                    value={draft.expiryDate}
                    onChange={(event) => onChange({ expiryDate: event.target.value })}
                    disabled={disabled}
                    aria-describedby={`${id}-expiry-help`}
                />
                <FieldDescription id={`${id}-expiry-help`}>
                    {local ? `${local} on your clock.` : 'Leave it empty for a link that lasts.'}
                </FieldDescription>
            </Field>

            <Field>
                <FieldLabel htmlFor={`${id}-kind`}>Kind</FieldLabel>
                <Select value={draft.type} onValueChange={(type) => onChange({ type })} disabled={disabled}>
                    <SelectTrigger id={`${id}-kind`}>
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {Object.values(ShortlinkTypes).map((type) => (
                            <SelectItem key={type} value={type}>
                                {KINDS[type] ?? type}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <FieldDescription>A label for your own sorting. They all redirect the same way.</FieldDescription>
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:col-span-2">
                <label htmlFor={`${id}-wait`} className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
                    <span className="text-sm font-medium">Show a page on the way</span>
                    <span className="text-sm text-muted-foreground">
                        It says where the link goes and counts down before it leaves.
                    </span>
                </label>
                <div className="flex items-center gap-3">
                    {draft.interstitialEnabled && (
                        <NumberInput
                            aria-label="Seconds to wait"
                            className="w-28"
                            min={1}
                            max={60}
                            step={1}
                            decimalScale={0}
                            suffix=" s"
                            value={draft.interstitialSeconds}
                            onChange={(value) => onChange({ interstitialSeconds: value ?? 0 })}
                            disabled={disabled}
                        />
                    )}
                    <Switch
                        id={`${id}-wait`}
                        checked={draft.interstitialEnabled}
                        onCheckedChange={(interstitialEnabled) => onChange({ interstitialEnabled })}
                        disabled={disabled}
                    />
                </div>
            </div>
        </div>
    );
}

/** A link's sheet: where it goes, its ending, how long it lasts. */
export function ShortlinkForm({
    shortlink,
    base,
    onSaved,
    onCancel,
}: {
    shortlink: ShortlinkRow;
    base: string;
    onSaved: () => void | Promise<void>;
    onCancel: () => void;
}) {
    const id = useId();
    const [draft, setDraft] = useState(() => toDraft(shortlink));
    const [saving, setSaving] = useState(false);
    const [tried, setTried] = useState(false);
    const [refused, setRefused] = useState<{ code?: string; message: string } | null>(null);
    const errors = draftErrors(draft, { endingRequired: true });
    const taken =
        refused?.code === 'DUPLICATE_SHORT_CODE' ? 'Another link has that ending. Try a different one.' : null;

    const change = (next: Partial<LinkDraft>) => {
        setDraft((previous) => ({ ...previous, ...next }));
        setRefused(null);
    };

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        setTried(true);
        if (errors.fullUrl || errors.shortCode) return;
        setSaving(true);
        setRefused(null);
        try {
            await api(`/api/shortlinks/${shortlink.id}`, {
                method: 'PATCH',
                body: toPayload(draft, shortlink.appId),
            });
            await onSaved();
        } catch (error) {
            setRefused(isApiError(error) ? error : { message: 'The link was not saved. Try again in a moment.' });
            setSaving(false);
        }
    };

    return (
        <form onSubmit={save} className="flex min-h-full flex-col gap-6" noValidate>
            <SheetHeader>
                <SheetTitle className="break-all font-mono">/{shortlink.shortCode}</SheetTitle>
                <SheetDescription>
                    Belongs to <span className="font-mono text-[0.8125rem]">{shortlink.appId || 'default'}</span>.
                    Change where it goes, and what you printed keeps working.
                </SheetDescription>
            </SheetHeader>
            <Field data-invalid={(tried && !!errors.fullUrl) || undefined}>
                <FieldLabel htmlFor={`${id}-to`}>Goes to</FieldLabel>
                <Input
                    id={`${id}-to`}
                    inputMode="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={draft.fullUrl}
                    onChange={(event) => change({ fullUrl: event.target.value })}
                    disabled={saving}
                    aria-invalid={(tried && !!errors.fullUrl) || undefined}
                />
                {tried && errors.fullUrl && <FieldError>{errors.fullUrl}</FieldError>}
            </Field>
            <ShortlinkFields
                draft={draft}
                onChange={change}
                base={base}
                disabled={saving}
                endingError={taken ?? (tried ? errors.shortCode : null)}
            />
            {refused && !taken && (
                <Alert variant="destructive">
                    <AlertDescription>{refused.message}</AlertDescription>
                </Alert>
            )}
            <SheetFooter>
                <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
                    Cancel
                </Button>
                <Button type="submit" loading={saving}>
                    Save changes
                </Button>
            </SheetFooter>
        </form>
    );
}
