import { useCreateOrganization } from '@/hooks/useRBAC';
import { getErrorMessage } from '@/lib/api';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { slugFromName } from '@/lib/slug';
import { organizationIdAtom } from '@/ottabase/state/appState';
import type { OrganizationPlan } from '@/types/rbac';
import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    Input,
    PageHeader,
    PageSection,
    setStorageValue,
    toast,
} from '@ottabase/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useSetAtom } from 'jotai';
import { useState } from 'react';
import { ChoiceField, SHORT_CHOICES } from '../RoleChoice';
import { nameProblem, PLANS, slugProblem } from './components/organization-words';

const CURRENT_ORG_KEY = 'ottabase.current-org-id';

/**
 * /admin/access/organizations/new: the one form that creates an organization. The slug writes itself from the name until
 * someone types one. The plan is a platform admin's to set: the server drops it from anyone else's request, so anyone
 * else is not asked.
 */
export function OrganizationRegistrationPage() {
    const navigate = useNavigate();
    const { user } = useSession();
    const createMutation = useCreateOrganization();
    const setOrganizationId = useSetAtom(organizationIdAtom);
    const [name, setName] = useState('');
    const [ownSlug, setOwnSlug] = useState<string | null>(null);
    const [plan, setPlan] = useState<OrganizationPlan>('free');
    const [tried, setTried] = useState(false);

    const slug = ownSlug ?? slugFromName(name);
    const nameError = tried ? nameProblem(name) : null;
    const slugError = tried || ownSlug ? slugProblem(slug) : null;
    const sending = createMutation.isPending;

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        setTried(true);
        if (nameProblem(name) || slugProblem(slug)) return;
        createMutation.mutate(
            { name: name.trim(), slug, plan, status: 'active' },
            {
                onSuccess: (org) => {
                    toast.success(`${org.name} is ready`, { description: 'You are its owner. Invite the others.' });
                    setOrganizationId(org.id);
                    setStorageValue(CURRENT_ORG_KEY, org.id);
                    void navigate({ to: `/admin/access/organizations/${org.id}/members` as never });
                },
            },
        );
    };

    return (
        <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-8">
            <PageHeader
                title="New organization"
                description="A tenant of its own, with you as its first owner. You can change all of this later."
            />

            <PageSection split title="Identity" description="The name people see, and a short one for everything else.">
                <FieldGroup>
                    <Field data-invalid={nameError ? true : undefined}>
                        <FieldLabel htmlFor="organization-name">Name</FieldLabel>
                        <Input
                            id="organization-name"
                            autoFocus
                            autoComplete="organization"
                            placeholder="Acme Studio"
                            maxLength={100}
                            value={name}
                            disabled={sending}
                            aria-invalid={nameError ? true : undefined}
                            onChange={(event) => setName(event.target.value)}
                        />
                        {nameError && <FieldError>{nameError}</FieldError>}
                    </Field>
                    <Field data-invalid={slugError ? true : undefined}>
                        <FieldLabel htmlFor="organization-slug">Slug</FieldLabel>
                        <Input
                            id="organization-slug"
                            className="font-mono"
                            placeholder="acme-studio"
                            maxLength={100}
                            spellCheck={false}
                            value={slug}
                            disabled={sending}
                            aria-invalid={slugError ? true : undefined}
                            onChange={(event) => setOwnSlug(event.target.value || null)}
                        />
                        {slugError ? (
                            <FieldError>{slugError}</FieldError>
                        ) : (
                            <FieldDescription>
                                {ownSlug === null
                                    ? 'Written from the name as you type. No two organizations share one.'
                                    : 'Yours. Clear it to follow the name again.'}
                            </FieldDescription>
                        )}
                    </Field>
                </FieldGroup>
            </PageSection>

            {isPlatformAdmin(user) && (
                <PageSection split title="Plan" description="A label your app can read. It limits nothing by itself.">
                    <ChoiceField
                        legend="Plan"
                        hideLegend
                        choices={PLANS}
                        value={plan}
                        onChange={setPlan}
                        disabled={sending}
                        className={SHORT_CHOICES}
                    />
                </PageSection>
            )}

            {createMutation.isError && (
                <Alert variant="destructive">
                    <AlertTitle>The organization was not created</AlertTitle>
                    <AlertDescription>{getErrorMessage(createMutation.error)}</AlertDescription>
                </Alert>
            )}

            <div className="flex justify-end gap-2 border-t pt-5">
                <Button type="button" variant="ghost" asChild>
                    <Link to="/admin/access/organizations">Cancel</Link>
                </Button>
                <Button type="submit" loading={sending}>
                    Create organization
                </Button>
            </div>
        </form>
    );
}
