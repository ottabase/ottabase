import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from '@ottabase/ui';
import { useState } from 'react';

const CODE = '274913';

export default function InputOtpExample() {
    const [value, setValue] = useState('274');
    const full = value.length === CODE.length;
    const wrong = full && value !== CODE;
    return (
        <div className="flex flex-col items-center gap-4">
            <InputOTP
                maxLength={6}
                value={value}
                onChange={setValue}
                aria-label="Six-digit code"
                aria-invalid={wrong}
                aria-describedby="otp-says"
            >
                <InputOTPGroup>
                    {[0, 1, 2].map((index) => (
                        <InputOTPSlot key={index} index={index} aria-invalid={wrong} />
                    ))}
                </InputOTPGroup>
                <InputOTPSeparator />
                <InputOTPGroup>
                    {[3, 4, 5].map((index) => (
                        <InputOTPSlot key={index} index={index} aria-invalid={wrong} />
                    ))}
                </InputOTPGroup>
            </InputOTP>
            <p
                id="otp-says"
                role="status"
                className={
                    wrong
                        ? 'text-sm text-destructive-text'
                        : full
                          ? 'text-sm font-medium text-success-text'
                          : 'text-sm text-muted-foreground'
                }
            >
                {wrong
                    ? 'Not that one. Try 274 913.'
                    : full
                      ? 'That is it. You are in.'
                      : `${CODE.length - value.length} more to go.`}
            </p>
        </div>
    );
}
