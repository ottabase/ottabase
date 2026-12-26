import { Button, cn } from '@ottabase/ui';
import { Mail } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { mailboxOf } from './mailbox';

export interface EmailSentProps {
    /** The address it went to. Known mailboxes (Gmail, Outlook and so on) get a button that opens them. */
    email: string;
    /** What was sent and what it does. Default: "We sent a link to <email>." */
    children?: React.ReactNode;
    /** A heading, for a place that has none of its own. */
    title?: React.ReactNode;
    /** Your own drawing over the words. Default: an envelope. */
    picture?: React.ReactNode;
    /** Send it again. Left out, the option is not offered. */
    onResend?: () => void | Promise<void>;
    /** Go back and type another address. */
    onChangeEmail?: () => void;
    /** Seconds before it can be sent again: the server's own cooldown on one address. Default 60. */
    cooldownSeconds?: number;
    isLoading?: boolean;
    /** Why the last "send again" failed. */
    error?: React.ReactNode;
    /** A bot check (the `useTurnstile` widget) for sending again. */
    botCheck?: React.ReactNode;
    className?: string;
}

/** The screen after a link was mailed: where it went, how to open it, and what to do when it does not come. */
export function EmailSent({
    email,
    children,
    title,
    picture,
    onResend,
    onChangeEmail,
    cooldownSeconds = 60,
    isLoading = false,
    error,
    botCheck,
    className,
}: EmailSentProps) {
    const [left, setLeft] = useState(cooldownSeconds);
    const mailbox = mailboxOf(email);

    useEffect(() => {
        if (left <= 0) return;
        const timer = setTimeout(() => setLeft((seconds) => seconds - 1), 1000);
        return () => clearTimeout(timer);
    }, [left]);

    // A send that failed can be tried again at once, so the wait starts only when there is nothing to report. The caller
    // sets `error` as it resolves: look once that has reached the screen.
    const failed = useRef(false);
    failed.current = Boolean(error);
    const again = async () => {
        await onResend?.();
        setTimeout(() => {
            if (!failed.current) setLeft(cooldownSeconds);
        }, 0);
    };

    return (
        <div data-slot="email-sent" className={cn('flex flex-col gap-6', className)}>
            {picture ?? <Mail aria-hidden="true" strokeWidth={1.5} className="size-10 text-primary" />}
            <div className="flex flex-col gap-1.5" role="status">
                {title && <h2 className="text-xl font-semibold tracking-[-0.03em]">{title}</h2>}
                <p className="text-pretty text-[0.9375rem] leading-relaxed text-muted-foreground">
                    {children ?? (
                        <>
                            We sent a link to <strong className="font-medium text-foreground">{email}</strong>.
                        </>
                    )}
                </p>
            </div>
            {mailbox && (
                <Button asChild size="lg" className="w-full text-[0.9375rem]">
                    <a href={mailbox.url} target="_blank" rel="noopener noreferrer">
                        Open {mailbox.name}
                    </a>
                </Button>
            )}
            {(onResend || onChangeEmail) && (
                <div className="flex flex-col gap-3 border-t pt-5 text-sm">
                    <p className="text-muted-foreground">Nothing there? It can take a minute. Look in spam too.</p>
                    {botCheck}
                    {error && (
                        <p role="alert" className="text-destructive-text">
                            {error}
                        </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                        {onResend && (
                            <Button
                                type="button"
                                variant="outline"
                                loading={isLoading}
                                disabled={left > 0}
                                className="tabular-nums"
                                onClick={() => void again()}
                            >
                                {left > 0 ? `Send again in ${left} s` : 'Send it again'}
                            </Button>
                        )}
                        {onChangeEmail && (
                            <Button type="button" variant="ghost" disabled={isLoading} onClick={onChangeEmail}>
                                Use another address
                            </Button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
