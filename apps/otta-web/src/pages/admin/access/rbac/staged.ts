/** Changes to roles that are not saved yet: for each role, the permissions to give and to take. */
export type Staged = Record<string, { give: string[]; take: string[] }>;

const without = (list: string[], id: string) => list.filter((other) => other !== id);

/** Flip one cell. Flipping it back drops the change, so what is staged is always the difference from what is stored. */
export function toggle(staged: Staged, roleId: string, permission: string, stored: string[]): Staged {
    const { give, take } = staged[roleId] ?? { give: [], take: [] };
    const isStored = stored.includes(permission);
    const next = isStored
        ? { give, take: take.includes(permission) ? without(take, permission) : [...take, permission] }
        : { give: give.includes(permission) ? without(give, permission) : [...give, permission], take };
    const rest = Object.fromEntries(Object.entries(staged).filter(([id]) => id !== roleId));
    return next.give.length + next.take.length === 0 ? rest : { ...rest, [roleId]: next };
}

/** A role's permissions with its staged changes applied. */
export function withStaged(stored: string[], change?: { give: string[]; take: string[] }): string[] {
    if (!change) return stored;
    return [...stored.filter((id) => !change.take.includes(id)), ...change.give];
}

export const countStaged = (staged: Staged) =>
    Object.values(staged).reduce((sum, change) => sum + change.give.length + change.take.length, 0);
