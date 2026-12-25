import { MessageBox, ToggleGroup, ToggleGroupItem, type MessageTypes } from '@ottabase/ui';
import { useState } from 'react';

const MESSAGES: Partial<Record<MessageTypes, string>> = {
    info: 'The shop is closed until the fourth.',
    success: 'Your order is in. We start on it tomorrow.',
    warning: 'This proof is older than the artwork.',
    help: 'Not sure about the paper? Ask us for a sample pack.',
    loginRequired: 'Sign in to see your orders.',
    disconnected: 'You are offline. This page catches up when you are back.',
};

export default function MessageBoxExample() {
    const [type, setType] = useState<string>('disconnected');
    return (
        <div className="flex w-full flex-col items-center gap-4">
            <ToggleGroup
                type="single"
                value={type}
                onValueChange={(value) => value && setType(value)}
                aria-label="Kind of message"
                className="max-w-full overflow-x-auto"
            >
                {[...Object.keys(MESSAGES), 'an Error', 'loading'].map((name) => (
                    <ToggleGroupItem key={name} value={name} className="font-mono text-xs">
                        {name}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
            <div key={type} className="flex min-h-40 w-full max-w-lg items-center">
                {type === 'loading' ? (
                    <MessageBox isLoading loadingType="skeleton" />
                ) : type === 'an Error' ? (
                    <MessageBox message={new Error('The printer did not answer within ten seconds.')} />
                ) : (
                    <MessageBox messageType={type as MessageTypes} message={MESSAGES[type as MessageTypes]} />
                )}
            </div>
        </div>
    );
}
