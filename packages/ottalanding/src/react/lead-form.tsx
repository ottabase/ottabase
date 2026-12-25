'use client';

// The public half of the contact and signup sections: a small form that posts to the landing
// app's LEAD_ENDPOINT. Themes pass their own class names; behaviour is shared.

import { api, getErrorMessage, isApiError } from '@ottabase/api';
import { turnstileSiteKey, useTurnstile } from '@ottabase/ui/turnstile';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { LEAD_ENDPOINT, LEAD_TURNSTILE_ACTION, type LeadKind } from '../leads';
import { Tick } from './shared';

export type LeadFormClasses = {
    input: string;
    button: string;
    /** Visible labels (contact). The signup form labels its one field for screen readers only. */
    label: string;
    /** The thank-you note. */
    note: string;
    /** Field and form errors. */
    error: string;
    /** How the signup form holds its field and button; side by side from a tablet up by default. */
    row?: string;
};

const BUTTON = { contact: 'Send message', signup: 'Join the waitlist' } as const;
const THANKS = {
    contact: 'Your message is with us. We answer by email.',
    signup: 'You are on the list.',
} as const;

type LeadFormProps = {
    kind: LeadKind;
    buttonLabel?: string;
    successMessage?: string;
    classes: LeadFormClasses;
};

export function LeadForm({ kind, buttonLabel, successMessage, classes }: LeadFormProps) {
    const id = useId();
    const startedAt = useRef(0);
    const thanks = useRef<HTMLParagraphElement>(null);
    const form = useRef<HTMLFormElement>(null);
    const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [failure, setFailure] = useState<string>();
    // The site key is the `<meta name="turnstile-site-key">` the landing app's layout renders when
    // Turnstile is on. Read after mount, where the form can see whether it sits in one of the admin's
    // inert previews, which get no widget.
    const [siteKey, setSiteKey] = useState<string | null>(null);
    const human = useTurnstile(LEAD_TURNSTILE_ACTION, { siteKey });

    // Time spent on the form is one of the bot checks (see LEAD_MIN_FILL_MS).
    useEffect(() => {
        startedAt.current = Date.now();
        if (!form.current?.closest('[inert]')) setSiteKey(turnstileSiteKey());
    }, []);
    useEffect(() => {
        if (state === 'sent') thanks.current?.focus();
    }, [state]);
    // A refused field takes the cursor: on a phone it may be above the screen.
    useEffect(() => {
        if (Object.keys(errors).length) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
    }, [errors]);

    const submit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        setState('sending');
        setErrors({});
        setFailure(undefined);
        try {
            await api(LEAD_ENDPOINT, {
                method: 'POST',
                headers: await human.headers(),
                body: { ...fields, kind, pagePath: location.pathname, elapsedMs: Date.now() - startedAt.current },
            });
            setState('sent');
        } catch (error) {
            setState('idle');
            if (isApiError(error) && error.fieldErrors) {
                setErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])));
            } else {
                setFailure(getErrorMessage(error));
            }
        }
    };

    if (state === 'sent') {
        return (
            <p
                ref={thanks}
                tabIndex={-1}
                role="status"
                className={`flex items-start gap-3 outline-hidden ${classes.note}`}
            >
                <Tick className="otl-draw mt-[0.3em] h-[1em]! w-[1em]!" />
                <span className="min-w-0">{successMessage || THANKS[kind]}</span>
            </p>
        );
    }

    const field = (name: 'name' | 'email' | 'message', label: string, control: (props: object) => ReactNode) => {
        const fieldId = `${id}-${name}`;
        const error = errors[name];
        return (
            <div className="grid min-w-0 flex-1 gap-1.5">
                <label htmlFor={fieldId} className={kind === 'signup' ? 'sr-only' : classes.label}>
                    {label}
                </label>
                {control({
                    id: fieldId,
                    name,
                    required: true,
                    className: classes.input,
                    'aria-invalid': error ? true : undefined,
                    'aria-describedby': error ? `${fieldId}-error` : undefined,
                })}
                {error && (
                    <p id={`${fieldId}-error`} className={classes.error}>
                        {error}
                    </p>
                )}
            </div>
        );
    };

    return (
        <form
            ref={form}
            onSubmit={submit}
            className={
                kind === 'signup'
                    ? (classes.row ?? 'flex flex-col gap-3 @2xl:flex-row @2xl:flex-wrap @2xl:items-start')
                    : 'grid gap-5'
            }
            aria-busy={state === 'sending' || undefined}
        >
            {kind === 'contact' &&
                field('name', 'Name', (p) => <input {...p} type="text" autoComplete="name" maxLength={120} />)}
            {field('email', 'Email', (p) => (
                <input {...p} type="email" autoComplete="email" maxLength={254} placeholder="you@example.com" />
            ))}
            {kind === 'contact' && field('message', 'Message', (p) => <textarea {...p} rows={5} maxLength={4000} />)}
            {/* A field people never see; bots fill it in (see LandingLead.submit). */}
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
                <label>
                    Website
                    <input type="text" name="website" tabIndex={-1} autoComplete="off" />
                </label>
            </div>
            {/* A row of its own: beside the field it would squeeze it. */}
            {human.widget && <div className="basis-full">{human.widget}</div>}
            <button type="submit" disabled={state === 'sending'} className={`${classes.button} shrink-0`}>
                {/* Both labels keep their room, so the button does not change width while it sends. */}
                <span className="grid">
                    <span className={`[grid-area:1/1] ${state === 'sending' ? 'invisible' : ''}`}>
                        {buttonLabel || BUTTON[kind]}
                    </span>
                    <span className={`[grid-area:1/1] ${state === 'sending' ? '' : 'invisible'}`}>Sending…</span>
                </span>
            </button>
            {failure && (
                <p role="alert" className={`${classes.error} basis-full`}>
                    {failure}
                </p>
            )}
        </form>
    );
}
