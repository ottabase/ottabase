import type { OrganizationPlan, OrganizationStatus } from '@/types/rbac';
import { StatusChip, type Tone } from '@ottabase/ui';
import type { Choice } from '../../RoleChoice';

/** The names of the plans. What a plan allows is the app's to decide: nothing in the framework reads it. */
export const PLANS: Choice<OrganizationPlan>[] = [
    { value: 'free', title: 'Free' },
    { value: 'pro', title: 'Pro' },
    { value: 'enterprise', title: 'Enterprise' },
];

export const planName = (plan: string) => PLANS.find((entry) => entry.value === plan)?.title ?? plan;

export const ORGANIZATION_STATUSES: { value: OrganizationStatus; label: string; tone: Tone }[] = [
    { value: 'active', label: 'Active', tone: 'green' },
    { value: 'suspended', label: 'Suspended', tone: 'red' },
    { value: 'cancelled', label: 'Cancelled', tone: 'amber' },
];

export function OrganizationStatusChip({ status }: { status: string }) {
    const entry = ORGANIZATION_STATUSES.find((candidate) => candidate.value === status);
    return <StatusChip tone={entry?.tone ?? 'neutral'}>{entry?.label ?? status}</StatusChip>;
}

/** Why a slug would be refused, or null. The same rule wherever one is typed. */
export function slugProblem(slug: string): string | null {
    if (!slug.trim()) return 'Give it a slug, such as acme-inc.';
    if (!/^[a-z0-9-]+$/.test(slug)) return 'Use lowercase letters, numbers and hyphens only.';
    if (slug.length < 2) return 'Use at least 2 characters.';
    return null;
}

export function nameProblem(name: string): string | null {
    if (!name.trim()) return 'Give the organization a name.';
    return name.trim().length < 2 ? 'Use at least 2 characters.' : null;
}
