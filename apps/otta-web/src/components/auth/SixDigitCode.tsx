/**
 * The six-digit authenticator code field: two groups of three, the way the app shows them, over a line that fills with
 * the digits and runs while they are checked. A pasted "123 456" loses its space. It stays enabled while a code is
 * checked, so a wrong code can be cleared without losing focus; callers guard re-entry themselves. `errorId` points at
 * the visible error so screen readers hear it with the field.
 */
import { InputOTP, InputOTPGroup, InputOTPSlot, Progress, cn } from '@ottabase/ui';
import type { Ref } from 'react';

const LENGTH = 6;
const SLOT = 'h-14 w-auto min-w-0 flex-1 rounded-md border font-mono text-2xl tabular-nums first:border-l';

export function SixDigitCode({
    value,
    onChange,
    onComplete,
    inputRef,
    errorId,
    autoFocus,
    busy = false,
}: {
    value: string;
    onChange: (value: string) => void;
    onComplete: (value: string) => void;
    inputRef?: Ref<HTMLInputElement>;
    /** Id of the error shown for the last code, if any. */
    errorId?: string;
    autoFocus?: boolean;
    /** The code is being checked: the line under it runs. */
    busy?: boolean;
}) {
    const slots = (from: number) => (
        <InputOTPGroup className="min-w-0 flex-1 gap-1.5">
            {[0, 1, 2].map((offset) => (
                <InputOTPSlot
                    key={from + offset}
                    index={from + offset}
                    aria-invalid={errorId ? true : undefined}
                    className={SLOT}
                />
            ))}
        </InputOTPGroup>
    );
    return (
        <div className="flex w-full max-w-sm flex-col gap-3">
            <InputOTP
                ref={inputRef}
                maxLength={LENGTH}
                value={value}
                onChange={onChange}
                onComplete={onComplete}
                autoFocus={autoFocus}
                inputMode="numeric"
                pattern="^\d+$"
                pasteTransformer={(pasted) => pasted.replace(/\D/g, '')}
                autoComplete="one-time-code"
                aria-label="Six-digit code"
                aria-describedby={errorId}
                aria-invalid={errorId ? true : undefined}
                containerClassName="w-full gap-3 sm:gap-4"
            >
                {slots(0)}
                {slots(3)}
            </InputOTP>
            <Progress
                aria-hidden="true"
                value={busy ? null : (value.length / LENGTH) * 100}
                className={cn('h-0.5', errorId && !value && 'bg-destructive-line')}
            />
        </div>
    );
}
