import {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
    InputGroupText,
    InputGroupTextarea,
    Kbd,
} from '@ottabase/ui';
import { ArrowUp, Check, Paperclip, Search } from 'lucide-react';
import { useState } from 'react';

export default function InputGroupExample() {
    const [address, setAddress] = useState('marie-and-pierre');
    const [message, setMessage] = useState('');
    return (
        <div className="grid w-full max-w-2xl gap-5 sm:grid-cols-2">
            <InputGroup>
                <InputGroupAddon>
                    <InputGroupText>fernhill.example/</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                    aria-label="Address of the page"
                    value={address}
                    onChange={(event) => setAddress(event.target.value.replace(/\W+/g, '-').toLowerCase())}
                />
                {address.length > 2 && (
                    <InputGroupAddon align="inline-end">
                        <Check className="draw-in text-success-text" aria-label="Free to use" />
                    </InputGroupAddon>
                )}
            </InputGroup>

            <InputGroup>
                <InputGroupAddon>
                    <Search />
                </InputGroupAddon>
                <InputGroupInput aria-label="Search orders" placeholder="Search orders" />
                <InputGroupAddon align="inline-end">
                    <Kbd>/</Kbd>
                </InputGroupAddon>
            </InputGroup>

            <InputGroup className="sm:col-span-2">
                <InputGroupTextarea
                    aria-label="Message"
                    placeholder="Write to the workshop"
                    rows={2}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                />
                <InputGroupAddon align="block-end">
                    <InputGroupButton size="icon-sm" aria-label="Attach a file">
                        <Paperclip />
                    </InputGroupButton>
                    <InputGroupText className="ml-auto text-xs tabular-nums">{message.length} of 280</InputGroupText>
                    <InputGroupButton size="icon-sm" variant="default" aria-label="Send" disabled={!message.trim()}>
                        <ArrowUp />
                    </InputGroupButton>
                </InputGroupAddon>
            </InputGroup>
        </div>
    );
}
