'use client';

// ============================================================
// @ottabase/alerts/react: adding a channel, or changing one
// ============================================================
// Targets are never shown back: a change leaves a secret field blank to keep what is stored.
// ============================================================

import {
    Button,
    Checkbox,
    cn,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldTitle,
    Input,
    NativeSelect,
    NativeSelectOption,
    NumberInput,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { Hash, Mail, MessageSquare, Plus, Send, Siren, Webhook, type LucideIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ChannelInput, ChannelMode, ChannelType, ChannelView, Severity } from '../types';
import { useAlertActions, type ChannelTypeInfo } from './hooks';

export const TYPE_ICON: Record<ChannelType, LucideIcon> = {
    email: Mail,
    slack: Hash,
    discord: MessageSquare,
    telegram: Send,
    pagerduty: Siren,
    webhook: Webhook,
};

/** Where to find the address or the key, in the other product's own words. */
const TYPE_HELP: Record<ChannelType, string> = {
    email: 'Sent through the app. Up to ten addresses.',
    slack: 'In Slack: Apps, Incoming Webhooks, Add to a channel. Then paste the URL here.',
    discord: 'In the channel settings: Integrations, Webhooks, New webhook, Copy URL.',
    telegram: 'Create a bot with @BotFather and add it to the chat. A group ID starts with -100.',
    pagerduty: 'In a service: Integrations, Events API v2. It pages at once and is never limited or gathered.',
    webhook: 'A JSON POST to your own address, signed with X-Ottabase-Signature.',
};

interface Draft {
    name: string;
    type: ChannelType;
    minSeverity: Severity;
    sources: string;
    mode: ChannelMode;
    digestHour: number | null;
    maxPerHour: number | null;
    to: string;
    url: string;
    botToken: string;
    chatId: string;
    routingKey: string;
    signingSecret: string;
    rotateSigningSecret: boolean;
}

const blank = (type: ChannelType = 'slack'): Draft => ({
    name: '',
    type,
    minSeverity: type === 'pagerduty' ? 'critical' : 'info',
    sources: '',
    mode: 'immediate',
    digestHour: 8,
    maxPerHour: 30,
    to: '',
    url: '',
    botToken: '',
    chatId: '',
    routingKey: '',
    signingSecret: '',
    rotateSigningSecret: false,
});

const draftOf = (channel: ChannelView): Draft => ({
    ...blank(channel.type),
    name: channel.name,
    minSeverity: channel.minSeverity,
    sources: (channel.sources ?? []).join(', '),
    mode: channel.mode,
    digestHour: channel.digestHour,
    maxPerHour: channel.maxPerHour,
    to: (channel.config.to ?? []).join(', '),
    chatId: channel.config.chatId ?? '',
});

/** The input to send: only the target fields the type has, and on a change only the secrets typed in. */
function inputOf(draft: Draft, editing: boolean): ChannelInput {
    const secret = (value: string) => (value.trim() ? value.trim() : editing ? undefined : '');
    const input: ChannelInput = {
        name: draft.name,
        minSeverity: draft.minSeverity,
        sources: draft.sources.trim() ? draft.sources.split(',') : null,
        mode: draft.mode,
        digestHour: draft.digestHour ?? 0,
        maxPerHour: draft.maxPerHour ?? 0,
        ...(editing ? {} : { type: draft.type }),
    };
    switch (draft.type) {
        case 'email':
            return { ...input, to: draft.to };
        case 'slack':
        case 'discord':
            return { ...input, url: secret(draft.url) };
        case 'telegram':
            return { ...input, botToken: secret(draft.botToken), chatId: draft.chatId };
        case 'pagerduty':
            return { ...input, routingKey: secret(draft.routingKey) };
        case 'webhook':
            return {
                ...input,
                url: secret(draft.url),
                signingSecret: draft.signingSecret.trim() || undefined,
                ...(draft.rotateSigningSecret ? { rotateSigningSecret: true } : {}),
            };
    }
}

const showIt = (node: HTMLElement | null) => {
    node?.scrollIntoView?.({ block: 'nearest' });
};

/** The content of the sheet. Mounted per opening, so a refused save does not greet the next channel. */
export function ChannelForm({
    types,
    sources,
    editing,
    onSaved,
    onCancel,
}: {
    types: ChannelTypeInfo[];
    sources: string[];
    editing: ChannelView | null;
    onSaved: (revealedSecret: string | null) => void;
    onCancel: () => void;
}) {
    const [draft, setDraft] = useState<Draft>(() => (editing ? draftOf(editing) : blank()));
    const { create, update } = useAlertActions();
    const saving = create.isPending || update.isPending;
    const error = (create.error ?? update.error)?.message ?? null;
    const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
        setDraft((current) => ({ ...current, [key]: value }));
    const batches = types.find((info) => info.type === draft.type)?.batches ?? true;
    const keep = editing ? `Leave empty to keep ${editing.hint ?? 'the stored one'}` : undefined;
    const chosenSources = draft.sources
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const input = inputOf(draft, !!editing);
        const saved = editing
            ? await update.mutateAsync({ id: editing.id, ...input }).catch(() => null)
            : await create.mutateAsync(input).catch(() => null);
        if (saved) onSaved(saved.data.signingSecret ?? null);
    };

    return (
        <form onSubmit={submit} className="flex flex-1 flex-col gap-6">
            <SheetHeader>
                <SheetTitle>{editing ? `Change ${editing.name}` : 'New channel'}</SheetTitle>
                <SheetDescription>{TYPE_HELP[draft.type]}</SheetDescription>
            </SheetHeader>

            <FieldGroup>
                {!editing && (
                    <Field>
                        <FieldTitle id="alert-channel-type">Send to</FieldTitle>
                        <div role="group" aria-labelledby="alert-channel-type" className="grid grid-cols-3 gap-2">
                            {types.map((info) => {
                                const Icon = TYPE_ICON[info.type];
                                const on = info.type === draft.type;
                                return (
                                    <button
                                        key={info.type}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => setDraft({ ...blank(info.type), name: draft.name })}
                                        className={cn(
                                            'flex h-[4.5rem] flex-col items-start justify-between rounded-md border p-3 text-sm font-medium transition duration-fast ease-theme',
                                            on
                                                ? 'border-primary bg-accent text-accent-foreground'
                                                : 'border-input hover:border-faint-foreground',
                                        )}
                                    >
                                        <Icon className="draw-line size-4" aria-hidden="true" />
                                        {info.label}
                                    </button>
                                );
                            })}
                        </div>
                    </Field>
                )}

                <Field>
                    <FieldLabel htmlFor="alert-channel-name">Name</FieldLabel>
                    <Input
                        id="alert-channel-name"
                        value={draft.name}
                        placeholder="On-call"
                        onChange={(event) => set('name', event.target.value)}
                        required
                    />
                </Field>

                {draft.type === 'email' && (
                    <Field>
                        <FieldLabel htmlFor="alert-channel-to">Recipients</FieldLabel>
                        <Input
                            id="alert-channel-to"
                            value={draft.to}
                            placeholder="ops@example.com, cto@example.com"
                            onChange={(event) => set('to', event.target.value)}
                        />
                    </Field>
                )}
                {(draft.type === 'slack' || draft.type === 'discord' || draft.type === 'webhook') && (
                    <Field>
                        <FieldLabel htmlFor="alert-channel-url">
                            {draft.type === 'webhook' ? 'URL' : 'Webhook URL'}
                        </FieldLabel>
                        <Input
                            id="alert-channel-url"
                            type="url"
                            autoComplete="off"
                            className="font-mono"
                            value={draft.url}
                            placeholder={
                                {
                                    slack: 'https://hooks.slack.com/services/…',
                                    discord: 'https://discord.com/api/webhooks/…',
                                    webhook: 'https://example.com/alerts',
                                }[draft.type]
                            }
                            onChange={(event) => set('url', event.target.value)}
                        />
                        {keep && <FieldDescription>{keep}.</FieldDescription>}
                    </Field>
                )}
                {draft.type === 'telegram' && (
                    <>
                        <Field>
                            <FieldLabel htmlFor="alert-channel-token">Bot token</FieldLabel>
                            <Input
                                id="alert-channel-token"
                                autoComplete="off"
                                className="font-mono"
                                value={draft.botToken}
                                placeholder="123456789:AA…"
                                onChange={(event) => set('botToken', event.target.value)}
                            />
                            {keep && <FieldDescription>{keep}.</FieldDescription>}
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="alert-channel-chat">Chat ID</FieldLabel>
                            <Input
                                id="alert-channel-chat"
                                className="font-mono"
                                value={draft.chatId}
                                placeholder="-1001234567890 or @channel"
                                onChange={(event) => set('chatId', event.target.value)}
                            />
                        </Field>
                    </>
                )}
                {draft.type === 'pagerduty' && (
                    <Field>
                        <FieldLabel htmlFor="alert-channel-key">Integration key</FieldLabel>
                        <Input
                            id="alert-channel-key"
                            autoComplete="off"
                            className="font-mono"
                            value={draft.routingKey}
                            onChange={(event) => set('routingKey', event.target.value)}
                        />
                        {keep && <FieldDescription>{keep}.</FieldDescription>}
                    </Field>
                )}
                {draft.type === 'webhook' && (
                    <Field>
                        <FieldLabel htmlFor="alert-channel-signing">Signing secret</FieldLabel>
                        <Input
                            id="alert-channel-signing"
                            autoComplete="off"
                            className="font-mono"
                            value={draft.signingSecret}
                            disabled={draft.rotateSigningSecret}
                            onChange={(event) => set('signingSecret', event.target.value)}
                        />
                        <FieldDescription>
                            {editing ? 'Leave empty to keep the current one.' : 'Leave empty and one is made for you.'}
                        </FieldDescription>
                        {editing && (
                            <label className="flex min-h-8 cursor-pointer items-center gap-2.5 text-sm">
                                <Checkbox
                                    checked={draft.rotateSigningSecret}
                                    onCheckedChange={(checked) => set('rotateSigningSecret', checked === true)}
                                />
                                Make a new one. The old one stops working at once.
                            </label>
                        )}
                    </Field>
                )}

                <Field>
                    <FieldTitle>Which alerts</FieldTitle>
                    <ToggleGroup
                        type="single"
                        className="!w-fit max-w-full"
                        value={draft.minSeverity}
                        onValueChange={(value) => value && set('minSeverity', value as Severity)}
                        aria-label="Which alerts"
                    >
                        <ToggleGroupItem value="info">All</ToggleGroupItem>
                        <ToggleGroupItem value="warning">Warning and critical</ToggleGroupItem>
                        <ToggleGroupItem value="critical">Critical</ToggleGroupItem>
                    </ToggleGroup>
                </Field>

                <Field>
                    <FieldLabel htmlFor="alert-channel-sources">Only from</FieldLabel>
                    <Input
                        id="alert-channel-sources"
                        className="font-mono"
                        value={draft.sources}
                        placeholder="Every source"
                        onChange={(event) => set('sources', event.target.value)}
                    />
                    <FieldDescription>
                        A source, such as vault, or one kind of alert from it, such as vault:backup.failed.
                    </FieldDescription>
                    {sources.some((source) => !chosenSources.includes(source)) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {sources
                                .filter((source) => !chosenSources.includes(source))
                                .map((source) => (
                                    <Button
                                        key={source}
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="font-mono"
                                        aria-label={`Only from ${source}`}
                                        onClick={() => set('sources', [...chosenSources, source].join(', '))}
                                    >
                                        <Plus className="draw-line" />
                                        {source}
                                    </Button>
                                ))}
                        </div>
                    )}
                </Field>

                {batches && (
                    <>
                        <div className="grid grid-cols-2 gap-4">
                            <Field>
                                <FieldLabel htmlFor="alert-channel-mode">When</FieldLabel>
                                <NativeSelect
                                    id="alert-channel-mode"
                                    wrapperClassName="w-full"
                                    value={draft.mode}
                                    onChange={(event) => set('mode', event.target.value as ChannelMode)}
                                >
                                    <NativeSelectOption value="immediate">At once</NativeSelectOption>
                                    <NativeSelectOption value="digest">Once a day</NativeSelectOption>
                                </NativeSelect>
                            </Field>
                            {draft.mode === 'digest' ? (
                                <Field>
                                    <FieldLabel htmlFor="alert-channel-hour">At which hour, UTC</FieldLabel>
                                    <NumberInput
                                        id="alert-channel-hour"
                                        min={0}
                                        max={23}
                                        decimalScale={0}
                                        value={draft.digestHour}
                                        onChange={(value) => set('digestHour', value)}
                                    />
                                </Field>
                            ) : (
                                <Field>
                                    <FieldLabel htmlFor="alert-channel-cap">Most in one hour</FieldLabel>
                                    <NumberInput
                                        id="alert-channel-cap"
                                        min={1}
                                        max={1000}
                                        decimalScale={0}
                                        value={draft.maxPerHour}
                                        onChange={(value) => set('maxPerHour', value)}
                                    />
                                </Field>
                            )}
                        </div>
                        <p className="-mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">
                            {draft.mode === 'digest'
                                ? 'Critical alerts do not wait for it: they go at once.'
                                : 'Past the limit, the rest wait and go as one summary. Critical alerts are never held.'}
                        </p>
                    </>
                )}
            </FieldGroup>

            {/* A long form: the reason brings itself into view, clear of the foot that lies over the end of it */}
            {error && (
                <div ref={showIt} className="scroll-mb-24">
                    <FieldError>{error}</FieldError>
                </div>
            )}
            <SheetFooter>
                <Button type="button" variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
                <Button type="submit" loading={saving}>
                    {editing ? 'Save changes' : 'Create channel'}
                </Button>
            </SheetFooter>
        </form>
    );
}
