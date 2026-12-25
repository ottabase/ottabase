/**
 * Where a comment is written: a new one, a reply in its place in the thread, or an edit. One line until someone goes to
 * write; then the name fields (for a guest), the bot check and the button come out.
 *
 * It owns its text, so typing re-renders this box and not the conversation. `keep` holds the draft and the guest's name
 * for the next box, so closing a reply by accident loses nothing.
 */
import { COMMENT_AUTHOR_NAME_MAX_LENGTH, COMMENT_BODY_MAX_LENGTH } from '@ottabase/comments/types';
import { initials } from '@/components/Person';
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
    Button,
    Field,
    FieldError,
    FieldLabel,
    Input,
    Textarea,
    cn,
} from '@ottabase/ui';
import { useTurnstile } from '@ottabase/ui/turnstile';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { TURNSTILE_ACTIONS } from '../../../ottabase/turnstile';
import { type ConversationViewer, type GuestAuthor } from './thread';

/** Drafts by what they are for, and the guest's own name and email. Lives as long as the conversation is on screen. */
export interface ComposerMemory {
    drafts: Map<string, string>;
    guest: GuestAuthor;
}

export interface ComposerProps {
    /** What this box is for: 'new', or 'reply:<id>' / 'edit:<id>'. Keys the kept draft. */
    draftKey: string;
    keep: ComposerMemory;
    viewer: Pick<ConversationViewer, 'id' | 'name' | 'image'>;
    /** What is being written, for the field: "Write a comment", "Reply to Mara Quillon". */
    label: string;
    submitLabel: string;
    initial?: string;
    /** Open and focused from the start: a reply or an edit somebody just asked for. */
    open?: boolean;
    /** A guest's submit carries the bot check's token. False for a thread that is not on a server. */
    botCheck?: boolean;
    /** Resolves when it is stored; a rejection's message is shown under the text, which stays. */
    onSubmit: (body: string, guest: GuestAuthor | undefined, headers: Record<string, string>) => Promise<unknown>;
    onCancel?: () => void;
    /** Leave the writer's picture out: an edit sits beside it already. */
    bare?: boolean;
    className?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** From here on the count is worth saying. */
const COUNT_FROM = COMMENT_BODY_MAX_LENGTH - 500;

export function Composer({
    draftKey,
    keep,
    viewer,
    label,
    submitLabel,
    initial = '',
    open = false,
    botCheck = true,
    onSubmit,
    onCancel,
    bare = false,
    className,
}: ComposerProps) {
    const id = useId();
    const isGuest = !viewer.id;
    const [text, setText] = useState(() => keep.drafts.get(draftKey) ?? initial);
    const [guest, setGuest] = useState<GuestAuthor>(keep.guest);
    const [opened, setOpened] = useState(open);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [wrong, setWrong] = useState<{ name?: string; email?: string }>({});
    const box = useRef<HTMLTextAreaElement>(null);
    const nameField = useRef<HTMLInputElement>(null);
    const emailField = useRef<HTMLInputElement>(null);
    // One per box: a token is single use, and a widget can only sit in one form.
    const human = useTurnstile(TURNSTILE_ACTIONS.comment, isGuest && botCheck ? {} : { siteKey: null });

    const isOpen = opened || text.length > 0;
    const unchanged = text.trim() === initial.trim();

    useEffect(() => {
        if (!open || !box.current) return;
        const field = box.current;
        field.focus({ preventScroll: true });
        field.setSelectionRange(field.value.length, field.value.length);
        field.scrollIntoView?.({ block: 'nearest' });
    }, [open]);

    const write = (value: string) => {
        setText(value);
        if (value === initial) keep.drafts.delete(draftKey);
        else keep.drafts.set(draftKey, value);
    };
    const writeGuest = (field: keyof GuestAuthor, value: string) => {
        setGuest((prev) => {
            const next = { ...prev, [field]: value };
            keep.guest = next;
            return next;
        });
        setWrong((prev) => ({ ...prev, [field]: undefined }));
    };

    const submit = async (event?: FormEvent) => {
        event?.preventDefault();
        const body = text.trim();
        if (!body || unchanged || busy) return;
        const who = { name: guest.name.trim(), email: guest.email.trim() };
        if (isGuest) {
            const problems = {
                name: who.name ? undefined : 'Add your name. It is shown with your comment.',
                email:
                    !who.email || EMAIL.test(who.email)
                        ? undefined
                        : 'This is not an email address. Fix it or clear it.',
            };
            setWrong(problems);
            if (problems.name) return nameField.current?.focus();
            if (problems.email) return emailField.current?.focus();
        }
        setBusy(true);
        setError(null);
        try {
            // Signed-in commenters skip the bot check, so only a guest waits for a token.
            await onSubmit(body, isGuest ? who : undefined, isGuest ? await human.headers() : {});
            keep.drafts.delete(draftKey);
            setText(initial);
            setOpened(false);
        } catch (failure) {
            setError((failure instanceof Error && failure.message) || 'It was not sent. Try again.');
        } finally {
            setBusy(false);
        }
    };

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void submit();
        }
        // Escape closes a box that holds nothing to lose
        if (event.key === 'Escape' && unchanged) {
            event.stopPropagation();
            setOpened(false);
            if (onCancel) onCancel();
            else event.currentTarget.blur();
        }
    };

    const name = isGuest ? guest.name : viewer.name || 'You';
    return (
        <form noValidate onSubmit={submit} className={cn('flex min-w-0 gap-[var(--thread-gap,0.75rem)]', className)}>
            {!bare && (
                <Avatar className="mt-0.5 size-[var(--composer-avatar,2.25rem)]" aria-hidden="true">
                    {viewer.image && <AvatarImage src={viewer.image} alt="" />}
                    <AvatarFallback>{name.trim() ? initials({ name }) : ''}</AvatarFallback>
                </Avatar>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
                <Textarea
                    ref={box}
                    autosize
                    minRows={isOpen ? 3 : 1}
                    maxRows={16}
                    maxLength={COMMENT_BODY_MAX_LENGTH}
                    value={text}
                    aria-label={label}
                    aria-describedby={error ? `${id}-error` : undefined}
                    aria-invalid={error ? true : undefined}
                    placeholder={label}
                    onFocus={() => setOpened(true)}
                    onChange={(event) => write(event.target.value)}
                    onKeyDown={onKeyDown}
                    className="min-h-9 text-base sm:text-[0.9375rem]"
                />
                {isOpen && isGuest && (
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field className="gap-1.5">
                            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
                            <Input
                                id={`${id}-name`}
                                ref={nameField}
                                value={guest.name}
                                maxLength={COMMENT_AUTHOR_NAME_MAX_LENGTH}
                                autoComplete="name"
                                required
                                aria-invalid={wrong.name ? true : undefined}
                                aria-describedby={wrong.name ? `${id}-name-error` : undefined}
                                onChange={(event) => writeGuest('name', event.target.value)}
                                className="text-base sm:text-sm"
                            />
                            {wrong.name && <FieldError id={`${id}-name-error`}>{wrong.name}</FieldError>}
                        </Field>
                        <Field className="gap-1.5">
                            <FieldLabel htmlFor={`${id}-email`}>
                                Email
                                <span className="font-normal text-muted-foreground">optional, never shown</span>
                            </FieldLabel>
                            <Input
                                id={`${id}-email`}
                                ref={emailField}
                                type="email"
                                value={guest.email}
                                autoComplete="email"
                                aria-invalid={wrong.email ? true : undefined}
                                aria-describedby={wrong.email ? `${id}-email-error` : undefined}
                                onChange={(event) => writeGuest('email', event.target.value)}
                                className="text-base sm:text-sm"
                            />
                            {wrong.email && <FieldError id={`${id}-email-error`}>{wrong.email}</FieldError>}
                        </Field>
                    </div>
                )}
                {isOpen && human.widget}
                {error && (
                    <p id={`${id}-error`} role="alert" className="text-sm text-destructive-text">
                        {error}
                    </p>
                )}
                {isOpen && (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button type="submit" size="sm" loading={busy} disabled={!text.trim() || unchanged}>
                            {submitLabel}
                        </Button>
                        {onCancel && (
                            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
                                Cancel
                            </Button>
                        )}
                        {text.length > COUNT_FROM && (
                            <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                                {(COMMENT_BODY_MAX_LENGTH - text.length).toLocaleString()} characters left
                            </span>
                        )}
                    </div>
                )}
            </div>
        </form>
    );
}
