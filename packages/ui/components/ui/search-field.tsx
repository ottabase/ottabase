'use client';

import { Search, X } from 'lucide-react';
import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from './input-group';

export interface SearchFieldProps {
    /** What is searched, for a screen reader; the placeholder too unless one is given. */
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    /** What the server takes, so that a pasted text is cut here and not refused there. */
    maxLength?: number;
    className?: string;
}

/** The search box of a list: on the left of its toolbar. Escape and the cross clear it. */
export function SearchField({ label, value, onChange, placeholder = label, maxLength, className }: SearchFieldProps) {
    const input = React.useRef<HTMLInputElement>(null);
    return (
        <InputGroup data-slot="search-field" className={cn('w-full sm:w-72', className)}>
            <InputGroupAddon>
                <Search />
            </InputGroupAddon>
            <InputGroupInput
                ref={input}
                type="text"
                inputMode="search"
                aria-label={label}
                placeholder={placeholder}
                maxLength={maxLength}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => event.key === 'Escape' && value && onChange('')}
            />
            {value && (
                <InputGroupAddon align="inline-end">
                    <InputGroupButton
                        size="icon-xs"
                        aria-label="Clear the search"
                        onClick={() => {
                            onChange('');
                            // The cross leaves with the text
                            input.current?.focus();
                        }}
                    >
                        <X />
                    </InputGroupButton>
                </InputGroupAddon>
            )}
        </InputGroup>
    );
}
