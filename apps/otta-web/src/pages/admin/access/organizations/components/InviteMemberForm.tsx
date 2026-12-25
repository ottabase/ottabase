import { PersonAvatar } from '@/components/Person';
import { api } from '@/lib/api';
import type { MemberRole, MemberStatus } from '@/types/rbac';
import { OttaSelect, type ItemRendererProps, type OttaSelectItem } from '@ottabase/ottaselect';
import {
    Button,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldTitle,
    Input,
    SheetFooter,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { isEmail } from '@ottabase/utils/string';
import { useState } from 'react';
import { SheetError } from '../../../SheetError';
import { RoleChoice } from '../../RoleChoice';

export interface InviteMemberFormProps {
    /** Rejects with the message to show under the form. */
    onSubmit: (data: InviteMemberFormData) => Promise<void>;
    onCancel: () => void;
}

export interface InviteMemberFormData {
    userId?: string;
    email?: string;
    role: MemberRole;
    status?: MemberStatus;
}

interface InvitableUserRecord {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
}

export interface InvitableUserOption extends OttaSelectItem {
    email?: string;
    image?: string | null;
}

export async function searchInvitableUsers(searchQuery: string): Promise<InvitableUserOption[]> {
    const query = searchQuery.trim();
    if (query.length < 2) {
        return [];
    }

    const response = await api<{ data: InvitableUserRecord[] }>('/api/admin/users/search', {
        params: {
            q: query,
            limit: 12,
        },
    });

    return response.data.map((user) => ({
        id: user.id,
        name: user.name?.trim() || user.email?.trim() || user.id,
        email: user.email ?? '',
        image: user.image,
    }));
}

function UserOption({ option }: { option: InvitableUserOption }) {
    return (
        <div className="flex items-center gap-3">
            <PersonAvatar person={option} />
            <div className="min-w-0">
                <div className="truncate text-sm font-medium">{option.name}</div>
                <div className="truncate text-xs text-muted-foreground">{option.email || option.id}</div>
            </div>
        </div>
    );
}

/** Add someone: an account that exists gets in at once, an address without one gets an invitation. */
export function InviteMemberForm({ onSubmit, onCancel }: InviteMemberFormProps) {
    const [by, setBy] = useState<'email' | 'existing'>('email');
    const [email, setEmail] = useState('');
    const [emailError, setEmailError] = useState<string | null>(null);
    const [user, setUser] = useState<InvitableUserOption | null>(null);
    const [role, setRole] = useState<MemberRole>('member');
    const [suspended, setSuspended] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        let payload: InviteMemberFormData;
        if (by === 'email') {
            const address = email.trim();
            if (!isEmail(address)) {
                setEmailError('Enter an email address, such as ana@example.com.');
                return;
            }
            // No status: the server decides. An address with an account is active at once, any other waits as invited.
            payload = { email: address, role };
        } else {
            if (!user) return;
            payload = { userId: String(user.id), role, status: suspended ? 'suspended' : 'active' };
        }
        setFormError(null);
        setSending(true);
        try {
            await onSubmit(payload);
        } catch (error) {
            setFormError(error instanceof Error ? error.message : 'Not added. Try again.');
        } finally {
            setSending(false);
        }
    };

    return (
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-6">
            <FieldGroup>
                <ToggleGroup
                    type="single"
                    value={by}
                    onValueChange={(value) => value && setBy(value as typeof by)}
                    aria-label="Add by"
                    className="w-fit"
                >
                    <ToggleGroupItem value="email">By email address</ToggleGroupItem>
                    <ToggleGroupItem value="existing">Someone with an account</ToggleGroupItem>
                </ToggleGroup>

                {by === 'email' ? (
                    <Field data-invalid={emailError ? true : undefined}>
                        <FieldLabel htmlFor="invite-email">Email address</FieldLabel>
                        <Input
                            id="invite-email"
                            autoFocus
                            type="email"
                            autoComplete="off"
                            placeholder="ana@example.com"
                            value={email}
                            aria-invalid={emailError ? true : undefined}
                            disabled={sending}
                            onChange={(event) => {
                                setEmail(event.target.value);
                                setEmailError(null);
                            }}
                        />
                        {emailError ? (
                            <FieldError>{emailError}</FieldError>
                        ) : (
                            <FieldDescription>
                                Without an account they get an invitation, and join as soon as they sign up with this
                                address.
                            </FieldDescription>
                        )}
                    </Field>
                ) : (
                    <Field>
                        <FieldTitle>Person</FieldTitle>
                        <OttaSelect
                            mode="single"
                            value={user}
                            onChange={(value) => setUser(value as InvitableUserOption | null)}
                            fetchCollection={searchInvitableUsers}
                            placeholder="Find someone"
                            searchPlaceholder="Name, email or user ID"
                            loadingMessage="Searching"
                            emptyMessage="Nobody found. Type at least 2 characters."
                            renderItem={({ item }: ItemRendererProps) => (
                                <UserOption option={item as InvitableUserOption} />
                            )}
                            renderValue={(item) => {
                                const option = item as InvitableUserOption;
                                return (
                                    <span className="truncate">
                                        {option.name}
                                        {option.email && option.email !== option.name && (
                                            <span className="text-muted-foreground"> {option.email}</span>
                                        )}
                                    </span>
                                );
                            }}
                            className="w-full"
                            disabled={sending}
                        />
                        <FieldDescription>
                            Organization admins find people by their full email address.
                        </FieldDescription>
                    </Field>
                )}

                <RoleChoice value={role} onChange={setRole} disabled={sending} />

                {by === 'existing' && (
                    <Field>
                        <FieldTitle>Access</FieldTitle>
                        <ToggleGroup
                            type="single"
                            value={suspended ? 'suspended' : 'active'}
                            onValueChange={(value) => value && setSuspended(value === 'suspended')}
                            aria-label="Access"
                            className="w-fit"
                        >
                            <ToggleGroupItem value="active">Right away</ToggleGroupItem>
                            <ToggleGroupItem value="suspended">Not yet</ToggleGroupItem>
                        </ToggleGroup>
                        <FieldDescription>
                            {suspended
                                ? 'They are added as suspended. Turn their access on from the list.'
                                : 'They can open the organization as soon as you add them.'}
                        </FieldDescription>
                    </Field>
                )}
            </FieldGroup>

            {formError && <SheetError title="They were not added" reason={formError} />}

            <SheetFooter>
                <Button type="button" variant="ghost" onClick={onCancel} disabled={sending}>
                    Cancel
                </Button>
                <Button type="submit" loading={sending} disabled={by === 'email' ? !email.trim() : !user}>
                    {by === 'email' ? 'Send invitation' : 'Add to organization'}
                </Button>
            </SheetFooter>
        </form>
    );
}
