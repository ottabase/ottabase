import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { useDeleteOrganization, useOrganization, useUpdateOrganization } from '@/hooks/useRBAC';
import { getErrorMessage } from '@/lib/api';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import type { OrganizationPlan, OrganizationRecord, OrganizationStatus } from '@/types/rbac';
import {
    Button,
    CopyButton,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    Input,
    NumberInput,
    PageSection,
    SaveBar,
    SkeletonRows,
    toast,
} from '@ottabase/ui';
import { JsonEditor, type JsonValue } from '@ottabase/ui/json-editor';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ConfirmByName } from '../../ConfirmByName';
import { ChoiceField, SHORT_CHOICES } from '../RoleChoice';
import {
    nameProblem,
    ORGANIZATION_STATUSES,
    OrganizationStatusChip,
    planName,
    PLANS,
    slugProblem,
} from './components/organization-words';
import { OrganizationHeader, useCurrentOrganization } from './components/OrganizationHeader';

interface Draft {
    name: string;
    slug: string;
    plan: OrganizationPlan;
    status: OrganizationStatus;
    maxMembers: number | null;
    features: string;
}

const draftOf = (org: OrganizationRecord): Draft => ({
    name: org.name,
    slug: org.slug,
    plan: org.plan,
    status: org.status,
    maxMembers: org.settings?.maxMembers ?? null,
    features: (org.settings?.features ?? []).join(', '),
});

const FIELD_NAMES: Record<keyof Draft, string> = {
    name: 'name',
    slug: 'slug',
    plan: 'plan',
    status: 'state',
    maxMembers: 'member limit',
    features: 'features',
};

/** The fields that differ from what is stored, by name. */
export function changedFields(draft: Draft, saved: Draft): string[] {
    return (Object.keys(FIELD_NAMES) as (keyof Draft)[])
        .filter((field) => draft[field] !== saved[field])
        .map((field) => FIELD_NAMES[field]);
}

/** What is stored now, under what somebody is typing: a field they changed stays theirs, any other follows the record. */
export function rebase(draft: Draft, before: Draft, now: Draft): Draft {
    const typed = Object.entries(draft).filter(([field, value]) => value !== before[field as keyof Draft]);
    return { ...now, ...Object.fromEntries(typed) };
}

export function OrganizationSettingsPage() {
    const { organizationId } = useParams({ strict: false }) as { organizationId: string };
    const { data: org, isLoading, error, refetch } = useOrganization(organizationId);
    useCurrentOrganization(organizationId);

    return (
        <div className="flex flex-col gap-8">
            <OrganizationHeader organizationId={organizationId} />
            {isLoading ? (
                <SkeletonRows label="Loading the settings" rows={4} />
            ) : error || !org ? (
                <ApiErrorDisplay
                    what="The settings"
                    error={error ?? new Error('This organization does not exist, or you are not in it.')}
                    onRetry={() => refetch()}
                />
            ) : (
                <OrganizationSettingsForm key={org.id} org={org} />
            )}
        </div>
    );
}

function OrganizationSettingsForm({ org }: { org: OrganizationRecord }) {
    const navigate = useNavigate();
    const { user } = useSession();
    const updateMutation = useUpdateOrganization();
    const deleteMutation = useDeleteOrganization();
    const saved = draftOf(org);
    const [draft, setDraft] = useState(saved);
    const [deleting, setDeleting] = useState(false);
    const set = <K extends keyof Draft>(field: K, value: Draft[K]) =>
        setDraft((current) => ({ ...current, [field]: value }));

    // A save, or a change made elsewhere. Neither may take away what is being typed, nor may a save that fails
    const stored = JSON.stringify(saved);
    const shown = useRef(saved);
    useEffect(() => {
        const now = JSON.parse(stored) as Draft;
        const before = shown.current;
        shown.current = now;
        setDraft((current) => rebase(current, before, now));
    }, [stored]);

    const changes = changedFields(draft, saved);
    const { blocker, allowNavigateRef } = useEditorLeaveGuard(changes.length > 0);
    const nameError = nameProblem(draft.name);
    const slugError = slugProblem(draft.slug);
    const saving = updateMutation.isPending;
    // The server drops plan and state from anyone else's request, so they read them here and do not edit them
    const platform = isPlatformAdmin(user);

    const save = () => {
        if (nameError || slugError) return;
        const { maxMembers, features, ...rest } = draft;
        const settingsChanged = maxMembers !== saved.maxMembers || features !== saved.features;
        updateMutation.mutate(
            {
                id: org.id,
                data: {
                    ...rest,
                    ...(settingsChanged && {
                        settings: {
                            ...org.settings,
                            maxMembers: maxMembers ?? undefined,
                            features: features
                                .split(',')
                                .map((feature) => feature.trim())
                                .filter(Boolean),
                        },
                    }),
                },
            },
            {
                onSuccess: (org) => {
                    // As the server keeps it: "a,b" comes back as "a, b"
                    setDraft(draftOf(org));
                    toast.success('Settings saved');
                },
                onError: (err) => toast.error('Not saved', { description: getErrorMessage(err) }),
            },
        );
    };

    const remove = () =>
        deleteMutation.mutate(org.id, {
            onSuccess: () => {
                toast.success(`${org.name} is deleted`);
                // Nothing is left that a change could be saved to
                allowNavigateRef.current = true;
                void navigate({ to: '/admin/access/organizations' });
            },
            onError: (err) => toast.error('Not deleted', { description: getErrorMessage(err) }),
        });

    return (
        <div className="flex max-w-3xl flex-col gap-8">
            <PageSection
                split
                title="Identity"
                description="The name people see, and a short one for everything else."
                className="border-t-0 pt-0"
            >
                <FieldGroup>
                    <Field data-invalid={nameError ? true : undefined}>
                        <FieldLabel htmlFor="organization-name">Name</FieldLabel>
                        <Input
                            id="organization-name"
                            value={draft.name}
                            maxLength={100}
                            disabled={saving}
                            aria-invalid={nameError ? true : undefined}
                            onChange={(event) => set('name', event.target.value)}
                        />
                        {nameError && <FieldError>{nameError}</FieldError>}
                    </Field>
                    <Field data-invalid={slugError ? true : undefined}>
                        <FieldLabel htmlFor="organization-slug">Slug</FieldLabel>
                        <Input
                            id="organization-slug"
                            className="font-mono"
                            value={draft.slug}
                            maxLength={100}
                            spellCheck={false}
                            disabled={saving}
                            aria-invalid={slugError ? true : undefined}
                            onChange={(event) => set('slug', event.target.value)}
                        />
                        {slugError && <FieldError>{slugError}</FieldError>}
                    </Field>
                </FieldGroup>
            </PageSection>

            <PageSection
                split
                title="Plan and state"
                description={platform ? 'Yours to set as a platform admin.' : 'Set by the people who run the platform.'}
            >
                {platform ? (
                    <div className="flex flex-col gap-7">
                        <ChoiceField
                            legend="Plan"
                            choices={PLANS}
                            value={draft.plan}
                            onChange={(plan) => set('plan', plan)}
                            disabled={saving}
                            className={SHORT_CHOICES}
                        />
                        <ChoiceField
                            legend="State"
                            choices={ORGANIZATION_STATUSES.map(({ value, label }) => ({ value, title: label }))}
                            value={draft.status}
                            onChange={(status) => set('status', status)}
                            disabled={saving}
                            className={SHORT_CHOICES}
                        />
                    </div>
                ) : (
                    <DataList className="gap-y-3">
                        <DataListItem>
                            <DataListLabel>Plan</DataListLabel>
                            <DataListValue>{planName(org.plan)}</DataListValue>
                        </DataListItem>
                        <DataListItem>
                            <DataListLabel>State</DataListLabel>
                            <DataListValue>
                                <OrganizationStatusChip status={org.status} />
                            </DataListValue>
                        </DataListItem>
                    </DataList>
                )}
            </PageSection>

            <PageSection
                split
                title="Limits and features"
                description="Kept with the organization for your app's own code to read. Ottabase does not enforce them."
            >
                <FieldGroup>
                    <Field>
                        <FieldLabel htmlFor="organization-max">Most members</FieldLabel>
                        <NumberInput
                            id="organization-max"
                            className="sm:max-w-40"
                            value={draft.maxMembers}
                            onChange={(value) => set('maxMembers', value || null)}
                            placeholder="No limit"
                            min={1}
                            max={10000}
                            decimalScale={0}
                            disabled={saving}
                        />
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="organization-features">Features</FieldLabel>
                        <Input
                            id="organization-features"
                            className="font-mono"
                            value={draft.features}
                            placeholder="rbac, audit, api"
                            disabled={saving}
                            onChange={(event) => set('features', event.target.value)}
                        />
                        <FieldDescription>Names with commas between them.</FieldDescription>
                    </Field>
                </FieldGroup>
            </PageSection>

            <PageSection split title="Record" description="For support and for scripts.">
                <div className="flex flex-col gap-5">
                    <DataList className="gap-y-3">
                        {[
                            { label: 'Organization ID', value: org.id },
                            { label: 'Owner ID', value: org.ownerId },
                        ].map((row) => (
                            <DataListItem key={row.label}>
                                <DataListLabel>{row.label}</DataListLabel>
                                <DataListValue className="flex items-center gap-1 font-mono text-[0.8125rem]">
                                    <span className="min-w-0 break-all">{row.value}</span>
                                    <CopyButton value={row.value} label={row.label.toLowerCase()} className="-my-1.5" />
                                </DataListValue>
                            </DataListItem>
                        ))}
                        <DataListItem>
                            <DataListLabel>Created</DataListLabel>
                            <DataListValue>
                                <RelativeTime value={org.createdAt} fallback="Unknown" />
                            </DataListValue>
                        </DataListItem>
                        <DataListItem>
                            <DataListLabel>Last changed</DataListLabel>
                            <DataListValue>
                                <RelativeTime value={org.updatedAt} fallback="Unknown" />
                            </DataListValue>
                        </DataListItem>
                    </DataList>
                    {[
                        { label: 'Stored settings', value: org.settings },
                        { label: 'Stored metadata', value: org.metadata },
                    ]
                        .filter((entry) => entry.value && Object.keys(entry.value).length > 0)
                        .map((entry) => (
                            <details key={entry.label} className="group text-sm">
                                <summary className="w-fit cursor-pointer rounded-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground">
                                    {entry.label}
                                </summary>
                                <JsonEditor readOnly value={entry.value as JsonValue} className="mt-3" />
                            </details>
                        ))}
                </div>
            </PageSection>

            <PageSection
                split
                title="Delete"
                description="The organization, everything its people made in it, and their way in. For good."
            >
                <Button variant="danger" onClick={() => setDeleting(true)}>
                    <Trash2 className="draw-line" />
                    Delete organization
                </Button>
            </PageSection>

            <SaveBar show={changes.length > 0} onDiscard={() => setDraft(saved)} onSave={save} saving={saving}>
                {nameError || slugError ? (
                    <span className="text-destructive-text">Fix the {nameError ? 'name' : 'slug'} to save.</span>
                ) : (
                    <>
                        Not saved yet: <strong className="font-medium">{changes.join(', ')}</strong>
                    </>
                )}
            </SaveBar>

            <UnsavedChangesDialog blocker={blocker} />
            <ConfirmByName
                open={deleting}
                onOpenChange={setDeleting}
                name={org.name}
                title={`Delete ${org.name}?`}
                description="Everything its people made in it goes with it, and they lose their way in. It cannot be undone."
                confirmLabel="Delete organization"
                pending={deleteMutation.isPending}
                onConfirm={remove}
            />
        </div>
    );
}
