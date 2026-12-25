/**
 * Permissions in words, and the questions the access pages ask of them. A permission is `resource:action`; either side
 * can be `*`. Matching is `permissionMatches`, the same function the Worker authorizes with.
 */
import { permissionMatches } from '@ottabase/utils/permissions';

const VERBS: Record<string, string> = { update: 'change', admin: 'administer', '*': 'do anything with' };
const NOUNS: Record<string, string> = {
    '*': 'anything',
    ai: 'AI',
    audit: 'the audit log',
    brand: 'the brand',
    org: 'the organization',
    platform: 'the platform',
};

export const actionWord = (action: string) => VERBS[action] ?? action;
export const resourceWord = (resource: string) => NOUNS[resource] ?? resource.replace(/[_-]/g, ' ');

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "posts:update" is "Change posts"; "*:*" is "Do anything". */
export function permissionWords(id: string): string {
    const [resource = '', action = ''] = id.split(':');
    if (id === '*:*') return 'Do anything';
    if (!action) return id;
    return capital(`${actionWord(action)} ${resourceWord(resource)}`);
}

/** Permissions with `*` first, then by resource and action: the order every list on these pages uses. */
export function sortPermissions(ids: Iterable<string>): string[] {
    const key = (id: string) => id.replace(/\*/g, ' ');
    return [...new Set(ids)].sort((a, b) => key(a).localeCompare(key(b)));
}

/** Every permission any of the roles holds: what this deployment authorizes on, never a fixed list that drifts from it. */
export function permissionCatalog(roles: { permissions?: string[] }[]): string[] {
    return sortPermissions(roles.flatMap((role) => role.permissions ?? []));
}

/** The grant that allows `permission`: the permission itself when held by name, else the wildcard that covers it. */
export function grantFor(granted: string[], permission: string): string | undefined {
    return granted.includes(permission)
        ? permission
        : granted.find((candidate) => permissionMatches(candidate, permission));
}

export type CellState = 'held' | 'covered' | 'none';

export function cellState(granted: string[], permission: string): CellState {
    const grant = grantFor(granted, permission);
    return grant === undefined ? 'none' : grant === permission ? 'held' : 'covered';
}

/** `resource:action`, both sides filled in: the only shape a wildcard or a check understands. */
export const isPermission = (value: string) => /^(\*|[a-z0-9_.-]+):(\*|[a-z0-9_.-]+)$/i.test(value);
