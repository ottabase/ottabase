/**
 * The fields the editors share: where a post is published, its tags, its address and how it looks in a search result. Each is one answer to one question, on the kit's controls.
 */
import { offersPostStatus } from '@/pages/admin/content/blog/blogStatuses';
import { generateSlug, POST_STATUSES, type PostStatus } from '@ottabase/ottablog';
import { OttaSelect, type OttaSelectItem } from '@ottabase/ottaselect';
import {
    cn,
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    NativeSelect,
    NativeSelectOption,
    Spinner,
    Switch,
    Textarea,
} from '@ottabase/ui';
import { Check } from 'lucide-react';
import { useId, type ReactNode } from 'react';

/** A setting that is on or off, with the words on the left and the switch where the eye ends. */
export function SwitchField({
    label,
    description,
    checked,
    onChange,
}: {
    label: string;
    description?: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) {
    const id = useId();
    return (
        <Field orientation="horizontal">
            <FieldContent>
                <FieldLabel htmlFor={id}>{label}</FieldLabel>
                {description && <FieldDescription>{description}</FieldDescription>}
            </FieldContent>
            <Switch id={id} checked={checked} onCheckedChange={onChange} />
        </Field>
    );
}

export interface PublishFieldsProps {
    status: PostStatus;
    onStatusChange: (status: PostStatus) => void;
    /** The accessible name of the status, when "Status" alone would be ambiguous on the page. */
    statusLabel?: string;
    canPublish: boolean;
    /** The stored status: someone who may not publish still sees the one the post already has. */
    storedStatus?: PostStatus;
    publishAt: string;
    onPublishAtChange: (value: string) => void;
    /** A date on a draft schedules it (articles). Otherwise the date belongs to the Scheduled status alone. */
    dateSchedules?: boolean;
    /** What the server said about who may publish. */
    note?: string;
    children?: ReactNode;
}

/** When a post goes live. */
export function PublishFields({
    status,
    onStatusChange,
    statusLabel = 'Status',
    canPublish,
    storedStatus,
    publishAt,
    onPublishAtChange,
    dateSchedules = false,
    note,
    children,
}: PublishFieldsProps) {
    const id = useId();
    const showDate = canPublish && (status === 'scheduled' || (dateSchedules && status === 'draft'));
    return (
        <>
            <Field>
                <FieldLabel htmlFor={`${id}-status`}>Status</FieldLabel>
                <NativeSelect
                    id={`${id}-status`}
                    aria-label={statusLabel}
                    value={status}
                    onChange={(event) => onStatusChange(event.target.value as PostStatus)}
                    wrapperClassName="w-full"
                    className="w-full"
                >
                    {Object.entries(POST_STATUSES)
                        .filter(([value]) => offersPostStatus(value, canPublish, storedStatus))
                        .map(([value, option]) => (
                            <NativeSelectOption key={value} value={value}>
                                {option.label}
                            </NativeSelectOption>
                        ))}
                </NativeSelect>
                {note ? (
                    <FieldDescription>{note}</FieldDescription>
                ) : (
                    <FieldDescription>{POST_STATUSES[status].description}</FieldDescription>
                )}
            </Field>
            {showDate && (
                <Field>
                    <FieldLabel htmlFor={`${id}-at`}>Goes live</FieldLabel>
                    <Input
                        id={`${id}-at`}
                        type="datetime-local"
                        value={publishAt}
                        onChange={(event) => onPublishAtChange(event.target.value)}
                    />
                    <FieldDescription>
                        {dateSchedules && status === 'draft'
                            ? 'Optional. Pick a time and the post publishes itself.'
                            : 'On your own clock.'}
                    </FieldDescription>
                </Field>
            )}
            {children}
        </>
    );
}

export interface TagsFieldProps {
    tags: OttaSelectItem[];
    value: OttaSelectItem[];
    onChange: (ids: string[]) => void;
    /** Adds a tag nobody has used yet. Left out for someone who may not change the shared list. */
    onCreate?: (input: { name: string; slug: string }) => Promise<{ id?: string } | undefined>;
}

/** Tags, searched as you type. A name that is not there yet is created from the same field. */
export function TagsField({ tags, value, onChange, onCreate }: TagsFieldProps) {
    return (
        <Field>
            <FieldLabel>Tags</FieldLabel>
            <OttaSelect
                mode="multiple"
                items={tags}
                value={value}
                onChange={(next) => onChange(((next as OttaSelectItem[]) ?? []).map((item) => item.id))}
                onCreate={
                    onCreate
                        ? async (label) => {
                              const name = label.trim();
                              const created = await onCreate({ name, slug: generateSlug(name) });
                              return created?.id ? { id: created.id, name } : null;
                          }
                        : undefined
                }
                searchable
                clearable
                showChips
                placeholder={onCreate ? 'Search or add a tag' : 'Search tags'}
                emptyMessage="No tag by that name"
            />
        </Field>
    );
}

/** How much of the room is used, drawn as a line: it runs along the field and turns amber where a result is cut off. */
export function LengthLine({ length, max }: { length: number; max: number }) {
    const over = length > max;
    return (
        <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-0.5 flex-1 overflow-hidden rounded-full bg-secondary">
                <span
                    className={cn(
                        'block h-full origin-left rounded-full transition duration-normal ease-theme',
                        over ? 'bg-warning' : 'bg-primary',
                    )}
                    style={{ transform: `scaleX(${Math.min(1, length / max)})` }}
                />
            </span>
            <span className={cn('text-xs tabular-nums', over ? 'text-warning-text' : 'text-muted-foreground')}>
                {length}/{max}
            </span>
        </div>
    );
}

export interface SearchFieldsValue {
    title: string;
    description: string;
    keywords: string;
    noIndex: boolean;
}

export const SEARCH_TITLE_MAX = 60;
export const SEARCH_DESCRIPTION_MAX = 160;

/** What a search engine will show, drawn as it shows it, above the fields that change it. */
export function SearchFields({
    value,
    onChange,
    fallbackTitle,
    fallbackDescription,
    path,
}: {
    value: SearchFieldsValue;
    onChange: (changes: Partial<SearchFieldsValue>) => void;
    /** The post's own title and summary, used until these say otherwise. */
    fallbackTitle: string;
    fallbackDescription: string;
    path: string;
}) {
    const id = useId();
    const title = value.title || fallbackTitle || 'Your title';
    const description = value.description || fallbackDescription;
    return (
        <>
            <div
                aria-hidden="true"
                className={cn(
                    'flex flex-col gap-1 rounded-lg border bg-background p-4 transition duration-normal ease-theme',
                    value.noIndex && 'opacity-45',
                )}
            >
                <span className="truncate font-mono text-[0.6875rem] text-muted-foreground">
                    {window.location.host}
                    {path}
                </span>
                <span className="line-clamp-2 text-base leading-snug text-info-text">{title}</span>
                <span className="line-clamp-3 text-[0.8125rem] leading-relaxed text-muted-foreground">
                    {description || 'The first lines of the post show here until you write a summary.'}
                </span>
            </div>
            <Field>
                <FieldLabel htmlFor={`${id}-title`}>Search title</FieldLabel>
                <Input
                    id={`${id}-title`}
                    value={value.title}
                    onChange={(event) => onChange({ title: event.target.value })}
                    placeholder={fallbackTitle || 'The post title'}
                />
                <LengthLine length={(value.title || fallbackTitle).length} max={SEARCH_TITLE_MAX} />
            </Field>
            <Field>
                <FieldLabel htmlFor={`${id}-description`}>Search description</FieldLabel>
                <Textarea
                    id={`${id}-description`}
                    value={value.description}
                    onChange={(event) => onChange({ description: event.target.value })}
                    placeholder={fallbackDescription || 'What someone gets from reading this'}
                    rows={3}
                />
                <LengthLine length={value.description.length} max={SEARCH_DESCRIPTION_MAX} />
            </Field>
            <Field>
                <FieldLabel htmlFor={`${id}-keywords`}>Keywords</FieldLabel>
                <Input
                    id={`${id}-keywords`}
                    value={value.keywords}
                    onChange={(event) => onChange({ keywords: event.target.value })}
                    placeholder="paper, colour, weekend"
                />
                <FieldDescription>Separated by commas.</FieldDescription>
            </Field>
            <SwitchField
                label="Hide from search engines"
                description="People with the link can still read it."
                checked={value.noIndex}
                onChange={(noIndex) => onChange({ noIndex })}
            />
        </>
    );
}

export interface AddressFieldProps {
    value: string;
    onChange: (value: string) => void;
    onBlur?: () => void;
    /** Its accessible name. */
    label?: string;
    /** What comes before it in the address, `/blog/`. */
    prefix: string;
    status: 'idle' | 'checking' | 'available' | 'taken';
    error?: string | null;
}

/** The post's address, written where it is read: under the title. */
export function AddressField({ value, onChange, onBlur, label = 'Address', prefix, status, error }: AddressFieldProps) {
    const id = useId();
    const problem = error ?? (status === 'taken' ? 'Another post has this address. Change a word.' : null);
    return (
        <Field className="gap-1.5" data-invalid={problem ? true : undefined}>
            <div className="group/address flex max-w-full items-center font-mono text-[0.8125rem] text-muted-foreground">
                {/* The prefix is part of the target: pressing it puts the cursor in the part you can change */}
                <span className="min-w-0 truncate" onClick={() => document.getElementById(id)?.focus()}>
                    {prefix}
                </span>
                <input
                    id={id}
                    aria-label={label}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    onBlur={onBlur}
                    placeholder="from-the-title"
                    spellCheck={false}
                    autoCapitalize="none"
                    aria-invalid={problem ? true : undefined}
                    className="h-8 min-w-24 max-w-full border-0 border-b border-transparent bg-transparent p-0 text-subtle-foreground outline-hidden transition duration-fast ease-theme placeholder:text-faint-foreground hover:border-input focus:border-primary focus:text-foreground aria-[invalid=true]:border-destructive max-sm:flex-1 sm:[field-sizing:content]"
                />
                <span role="status" className="ml-2 inline-flex shrink-0 items-center gap-1 font-sans text-xs">
                    {status === 'checking' && (
                        <>
                            <Spinner className="size-3.5" />
                            <span className="sr-only">Checking the address</span>
                        </>
                    )}
                    {status === 'available' && (
                        <>
                            <Check aria-hidden="true" className="draw-in size-3.5 text-success-text" />
                            Free to use
                        </>
                    )}
                </span>
            </div>
            {problem && <FieldError>{problem}</FieldError>}
        </Field>
    );
}
