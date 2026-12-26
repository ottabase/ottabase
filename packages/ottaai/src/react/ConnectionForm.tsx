'use client';

// ============================================================
// @ottabase/ottaai/react: provider, paste, test, done
// ============================================================

import {
    Alert,
    AlertDescription,
    Button,
    cn,
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Input,
    NativeSelect,
    PasswordInput,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { Check, ChevronDown, ExternalLink, TriangleAlert } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { CustodyDisclosure } from '../disclosure';
import { verifyFormState } from '../resolver/verify';
import type { CredentialView } from '../types';
import type { ProviderOption, SaveCredentialInput, useAiCredentials } from './hooks';
import { explainFailure, testTone } from './words';

/** Above this many providers a row of buttons is a wall; a menu it is. */
const MOST_BUTTONS = 12;

interface Draft {
    scope: 'user' | 'organization';
    label: string;
    provider: string;
    model: string;
    secret: string;
}

export function ConnectionForm({
    editing,
    providers,
    credentials,
    orgScopeAvailable,
    proxyName,
    custody,
    onDone,
}: {
    /** The saved connection being changed; null for a new one. */
    editing: CredentialView | null;
    providers: ProviderOption[];
    credentials: ReturnType<typeof useAiCredentials>;
    orgScopeAvailable: boolean;
    proxyName: string | null;
    custody: CustodyDisclosure;
    onDone: () => void;
}) {
    const id = useId();
    const [draft, setDraft] = useState<Draft>(() => ({
        scope: editing?.organizationId ? 'organization' : 'user',
        label: editing?.label ?? '',
        provider: editing?.provider ?? providers[0]?.id ?? '',
        model: editing?.model ?? '',
        // NEVER PREFILLED. That is exactly why the test has two modes.
        secret: '',
    }));
    const [failure, setFailure] = useState<string | null>(null);

    const provider = providers.find((entry) => entry.id === draft.provider);
    // A saved row can outlive its provider's registration; its id still names it.
    const name = provider?.displayName ?? draft.provider;
    const requiresKey = provider?.requiresKey !== false;
    const form = verifyFormState({
        editing: editing !== null,
        providerChanged: editing !== null && draft.provider !== editing.provider,
        providerRequiresKey: requiresKey,
        keyTyped: draft.secret.trim().length > 0,
    });

    const { create, update, test } = credentials;
    const saving = create.isPending || update.isPending;

    const change = (next: Partial<Draft>) => {
        setDraft((previous) => ({ ...previous, ...next }));
        setFailure(null);
        // An answer about other values would still be on screen, green.
        if ('secret' in next || 'provider' in next || 'model' in next) test.reset();
    };

    async function save(event: FormEvent) {
        event.preventDefault();
        if (saving || !form.canSave || !draft.provider) return;
        setFailure(null);
        const payload: SaveCredentialInput = {
            label: draft.label.trim() || null,
            provider: draft.provider,
            model: draft.model.trim() || null,
            // Blank means KEEP: send the field only when the user typed something.
            ...(draft.secret.trim() ? { secret: draft.secret.trim() } : {}),
        };
        try {
            if (editing) await update.mutateAsync({ id: editing.id, data: payload });
            else await create.mutateAsync({ ...payload, scope: draft.scope });
            onDone();
        } catch (error) {
            setFailure(error instanceof Error ? error.message : 'The connection was not saved. Try again in a moment.');
        }
    }

    async function runTest() {
        setFailure(null);
        try {
            if (form.testMode === 'saved' && editing) await test.mutateAsync({ credentialId: editing.id });
            else {
                await test.mutateAsync({
                    provider: draft.provider,
                    model: draft.model.trim() || null,
                    secret: draft.secret.trim(),
                });
            }
        } catch (error) {
            const { code, message } = error as { code?: string; message?: string };
            setFailure(explainFailure(code, { provider: name, model: draft.model.trim(), message }));
        }
    }

    const result = test.data;
    const tone = result && testTone(result);
    const who = draft.scope === 'organization' ? 'everyone in this workspace' : 'you';

    return (
        <form onSubmit={save} className="flex min-h-full flex-col gap-7" noValidate>
            <SheetHeader>
                <SheetTitle>{editing ? editing.label || name : 'Connect a provider'}</SheetTitle>
                <SheetDescription>
                    {editing
                        ? 'What you leave blank stays as it is.'
                        : 'Pick one, paste a key from your account there, and test it.'}
                </SheetDescription>
            </SheetHeader>
            <FieldGroup className="gap-6">
                {orgScopeAvailable && !editing && (
                    <Field>
                        <span id={`${id}-scope`} className="text-sm font-medium">
                            Who can use this key
                        </span>
                        <ToggleGroup
                            type="single"
                            aria-labelledby={`${id}-scope`}
                            value={draft.scope}
                            onValueChange={(scope) => scope && change({ scope: scope as Draft['scope'] })}
                        >
                            <ToggleGroupItem value="user">Just me</ToggleGroupItem>
                            <ToggleGroupItem value="organization">Everyone in this workspace</ToggleGroupItem>
                        </ToggleGroup>
                    </Field>
                )}

                {providers.length > MOST_BUTTONS ? (
                    <Field>
                        <FieldLabel htmlFor={`${id}-provider`}>Provider</FieldLabel>
                        <NativeSelect
                            id={`${id}-provider`}
                            value={draft.provider}
                            onChange={(event) => change({ provider: event.target.value, secret: '' })}
                        >
                            {!provider && draft.provider && <option value={draft.provider}>{draft.provider}</option>}
                            {providers.map((entry) => (
                                <option key={entry.id} value={entry.id}>
                                    {entry.displayName}
                                </option>
                            ))}
                        </NativeSelect>
                    </Field>
                ) : (
                    <fieldset className="flex min-w-0 flex-col gap-2">
                        <legend className="mb-2 text-sm font-medium">Provider</legend>
                        <div className="flex flex-wrap gap-2">
                            {providers.map((entry) => (
                                <label key={entry.id} className="relative">
                                    <input
                                        type="radio"
                                        name={`${id}-provider`}
                                        value={entry.id}
                                        checked={entry.id === draft.provider}
                                        onChange={() => change({ provider: entry.id, secret: '' })}
                                        className="peer sr-only"
                                    />
                                    <span className="flex h-(--control) cursor-pointer select-none items-center rounded-md border bg-card px-3 text-sm font-medium text-subtle-foreground transition-colors duration-fast ease-theme hover:border-input hover:text-foreground peer-checked:border-primary peer-checked:bg-accent peer-checked:text-accent-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                                        {entry.displayName}
                                    </span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                )}

                {requiresKey && (
                    <Field>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                            <FieldLabel htmlFor={`${id}-secret`}>API key</FieldLabel>
                            {provider?.docsUrl && (
                                <a
                                    href={provider.docsUrl}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    className="link-line inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                                >
                                    Get a key from {name}
                                    <ExternalLink aria-hidden="true" className="size-3.5" />
                                </a>
                            )}
                        </div>
                        <PasswordInput
                            id={`${id}-secret`}
                            // WITHOUT THIS, browser password managers offer to save the provider key and later
                            // autofill it, which both corrupts "leave blank to keep" and stores the key somewhere new.
                            autoComplete="off"
                            autoFocus={!editing}
                            spellCheck={false}
                            inputClassName="font-mono text-[0.8125rem]"
                            value={draft.secret}
                            placeholder={
                                editing && !form.needsKey
                                    ? 'Leave blank to keep the saved key'
                                    : (provider?.keyFormatHint ?? 'Paste the key')
                            }
                            onChange={(event) => change({ secret: event.target.value })}
                            aria-describedby={`${id}-secret-help`}
                        />
                        <FieldDescription id={`${id}-secret-help`}>
                            {editing && !form.needsKey
                                ? 'The saved key is never shown again. Paste a new one only to replace it.'
                                : form.needsKey && editing
                                  ? `${name} needs a key of its own. The saved one stays with the old provider.`
                                  : 'It is locked before it is stored, and never shown again.'}
                        </FieldDescription>
                    </Field>
                )}

                <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
                    <Field>
                        <FieldLabel htmlFor={`${id}-model`}>Model</FieldLabel>
                        <Input
                            id={`${id}-model`}
                            value={draft.model}
                            autoCapitalize="none"
                            spellCheck={false}
                            className="font-mono text-[0.8125rem]"
                            placeholder={provider?.models[0]?.id ?? 'The app picks one'}
                            onChange={(event) => change({ model: event.target.value })}
                            list={provider?.models.length ? `${id}-models` : undefined}
                            aria-describedby={`${id}-model-help`}
                        />
                        {provider?.models.length ? (
                            <datalist id={`${id}-models`}>
                                {provider.models.map((model) => (
                                    <option key={model.id} value={model.id}>
                                        {model.label}
                                    </option>
                                ))}
                            </datalist>
                        ) : null}
                        <FieldDescription id={`${id}-model-help`}>Leave it blank for the usual one.</FieldDescription>
                    </Field>
                    <Field>
                        <FieldLabel htmlFor={`${id}-label`}>Name</FieldLabel>
                        <Input
                            id={`${id}-label`}
                            value={draft.label}
                            placeholder={`My ${name} key`}
                            onChange={(event) => change({ label: event.target.value })}
                            aria-describedby={`${id}-label-help`}
                        />
                        <FieldDescription id={`${id}-label-help`}>Only to tell it apart in the list.</FieldDescription>
                    </Field>
                </div>

                <div role="status" className="empty:hidden">
                    {result && (
                        <p
                            className={cn(
                                'flex items-start gap-2 text-sm font-medium',
                                tone === 'success' && 'text-success-text',
                                tone === 'warning' && 'text-warning-text',
                                tone === 'destructive' && 'text-destructive-text',
                            )}
                        >
                            {tone === 'success' ? (
                                <Check aria-hidden="true" className="draw-in mt-0.5 size-4 shrink-0" />
                            ) : (
                                <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                            )}
                            {result.ok
                                ? `${name} answered${result.model ? ` with ${result.model.replace(/^.*\//, '')}` : ''}. The key works.`
                                : explainFailure(result.code, {
                                      provider: name,
                                      model: result.model ?? draft.model.trim(),
                                      message: result.message,
                                  })}
                        </p>
                    )}
                </div>

                {failure && (
                    <Alert variant="destructive">
                        <AlertDescription>{failure}</AlertDescription>
                    </Alert>
                )}
            </FieldGroup>

            <aside
                aria-label="What happens to the key"
                className="flex flex-col gap-4 border-t pt-6 text-sm leading-relaxed text-muted-foreground"
            >
                <dl className="flex flex-col gap-4 [&_dt]:font-medium [&_dt]:text-foreground">
                    <div>
                        <dt>It pays for calls by {who}</dt>
                        <dd>On your own account at {name}, at their prices. One test costs next to nothing.</dd>
                    </div>
                    <div>
                        <dt>Nobody can read it back</dt>
                        <dd>Not you, not support. Lost it? Make a new one there and paste it here.</dd>
                    </div>
                    <div>
                        <dt>Deleting it here ends it here</dt>
                        <dd>The stored key is gone for good. The key itself lives on at {name} until you revoke it.</dd>
                    </div>
                </dl>
                <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground [&::-webkit-details-marker]:hidden">
                        How it is kept{proxyName ? `, and why ${proxyName} sees it` : ''}
                        <ChevronDown
                            aria-hidden="true"
                            className="size-4 shrink-0 text-muted-foreground transition-transform duration-fast ease-theme group-open:rotate-180"
                        />
                    </summary>
                    <div className="mt-3 flex flex-col gap-3 text-xs leading-relaxed">
                        {custody.paragraphs.map((paragraph) => (
                            <p key={paragraph}>{paragraph}</p>
                        ))}
                    </div>
                </details>
            </aside>

            <SheetFooter>
                <Button
                    type="button"
                    variant="outline"
                    className="mr-auto"
                    onClick={() => void runTest()}
                    loading={test.isPending}
                    disabled={!form.canTest || !draft.provider || saving}
                >
                    {form.testMode === 'saved' ? 'Test the saved key' : 'Test key'}
                </Button>
                <Button type="button" variant="ghost" onClick={onDone} disabled={saving}>
                    Cancel
                </Button>
                <Button type="submit" loading={saving} disabled={!form.canSave || !draft.provider}>
                    {editing ? 'Save changes' : 'Connect'}
                </Button>
            </SheetFooter>
        </form>
    );
}
