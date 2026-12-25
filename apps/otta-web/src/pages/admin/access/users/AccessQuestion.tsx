import { PersonAvatar, type PersonLike } from '@/components/Person';
import type { RoleRecord } from '@/types/rbac';
import { Button, cn, Skeleton } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Link } from '@tanstack/react-router';
import { Building2, Check, Globe, KeyRound, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { actionWord, grantFor, permissionCatalog, resourceWord } from '../permissions';

export interface AskableOrganization {
    organizationId: string;
    /** Null while the name is on its way. */
    organizationName: string | null;
    /** The place on the team, which grants nothing by itself. */
    role?: string;
    /** The roles granted to them there: the only thing permissions come from. */
    grantedRoles: string[];
}

const selectClass =
    '[field-sizing:content] max-w-full cursor-pointer appearance-none truncate border-b-2 border-dotted border-input bg-transparent pb-0.5 font-heading font-semibold text-accent-foreground transition duration-fast ease-theme hover:border-primary focus-visible:border-primary';

const code = 'font-mono text-[0.875em]';

/**
 * Pick a verb, a thing and a place, and a line is drawn from the person through their place and their role to the answer,
 * matched as the Worker matches it. When the answer is no, the line breaks where it stops, and the way to mend it lies
 * in the gap.
 */
export function AccessQuestion({
    userId,
    person = {},
    name,
    organizations,
    roles,
    systemRoles = [],
}: {
    userId: string;
    person?: PersonLike;
    name: string;
    organizations: AskableOrganization[];
    roles: RoleRecord[];
    /** Roles held over the whole platform: a session carries their permissions into every organization. */
    systemRoles?: string[];
}) {
    const { actions, resources } = useMemo(() => {
        const parts = permissionCatalog(roles).map((id) => id.split(':'));
        const side = (index: 0 | 1) => [...new Set(parts.map((part) => part[index]))].filter((p) => p && p !== '*');
        return { actions: side(1), resources: side(0) };
    }, [roles]);
    const [action, setAction] = useState('delete');
    const [resource, setResource] = useState('posts');
    const [organizationId, setOrganizationId] = useState(organizations[0]?.organizationId);
    const [showCode, setShowCode] = useState(false);
    const place = organizations.find((org) => org.organizationId === organizationId) ?? organizations[0];
    if (!place || actions.length === 0 || resources.length === 0) return null;

    const verb = actions.includes(action) ? action : actions[0];
    const thing = resources.includes(resource) ? resource : resources[0];
    const permission = `${thing}:${verb}`;
    const recordOf = (role: string) => roles.find((record) => record.name === role);
    const permissionsOf = (role: string) => recordOf(role)?.permissions ?? [];
    // The organization's roles first, then the platform's: the order that explains the most with the least
    const held = [...place.grantedRoles, ...systemRoles];
    const [holder, grant] =
        held.map((role) => [role, grantFor(permissionsOf(role), permission)] as const).find(([, found]) => found) ?? [];
    const overPlatform = Boolean(holder) && !place.grantedRoles.includes(holder!);
    // The role that would do, and allows the least beside it
    const others = roles
        .filter((role) => grantFor(role.permissions ?? [], permission))
        .sort((a, b) => reachOf(a, roles) - reachOf(b, roles) || a.name.localeCompare(b.name));
    // Only a role of your own can be changed: the built-in ones stay as they are
    const widen = held.find((role) => recordOf(role) && !recordOf(role)?.isSystem);
    const placeName = place.organizationName ?? <Skeleton className="inline-block h-4 w-28 align-middle" />;

    const mend = grant ? null : widen ? (
        <Button size="sm" variant="outline" asChild>
            <Link to="/admin/access/rbac/permissions" search={{ find: permission } as never}>
                Change {widen}
            </Link>
        </Button>
    ) : others.length > 0 ? (
        <Button size="sm" variant="outline" aria-expanded={showCode} onClick={() => setShowCode((shown) => !shown)}>
            {held.length > 0 ? 'Give another role' : 'Give a role'}
        </Button>
    ) : null;
    const breaksAt = grant ? null : held.length > 0 ? 'answer' : 'role';

    return (
        <section aria-label="Ask what they can do" className="flex flex-col gap-8">
            <h2 className="flex flex-wrap items-baseline gap-x-2 gap-y-2 text-xl font-semibold leading-snug tracking-[-0.03em] sm:text-2xl">
                <span>Can {name}</span>
                <select
                    aria-label="Do what"
                    className={selectClass}
                    value={verb}
                    onChange={(e) => setAction(e.target.value)}
                >
                    {actions.map((value) => (
                        <option key={value} value={value}>
                            {actionWord(value)}
                        </option>
                    ))}
                </select>
                <select
                    aria-label="To what"
                    className={selectClass}
                    value={thing}
                    onChange={(e) => setResource(e.target.value)}
                >
                    {resources.map((value) => (
                        <option key={value} value={value}>
                            {resourceWord(value)}
                        </option>
                    ))}
                </select>
                <span>in</span>
                {place.organizationName === null ? (
                    <Skeleton className="h-6 w-52 self-center" />
                ) : organizations.length === 1 ? (
                    <span>{place.organizationName}?</span>
                ) : (
                    <span className="inline-flex min-w-0 max-w-full items-baseline">
                        <select
                            aria-label="In which organization"
                            className={selectClass}
                            value={place.organizationId}
                            onChange={(e) => setOrganizationId(e.target.value)}
                        >
                            {organizations.map((org) => (
                                <option key={org.organizationId} value={org.organizationId}>
                                    {org.organizationName}
                                </option>
                            ))}
                        </select>
                        ?
                    </span>
                )}
            </h2>

            {/* Made anew for each question, so the line is drawn for each answer */}
            <ol key={`${place.organizationId}-${permission}`} className="flex max-lg:flex-col">
                <Station
                    nth={0}
                    mark={<PersonAvatar person={person} className="size-9" />}
                    title={name}
                    note="This person"
                    next="on"
                />
                <Station
                    nth={1}
                    mark={overPlatform ? <Globe /> : <Building2 />}
                    title={overPlatform ? 'The whole platform' : placeName}
                    note={
                        overPlatform
                            ? 'Every organization, this one too'
                            : place.role
                              ? `Their place: ${place.role}`
                              : 'On the team'
                    }
                    next={breaksAt === 'role' ? 'broken' : 'on'}
                    mend={breaksAt === 'role' && mend}
                />
                <Station
                    nth={2}
                    off={breaksAt === 'role'}
                    mark={<KeyRound />}
                    title={
                        held.length === 0 ? (
                            'No role'
                        ) : (
                            <span className="font-mono text-[0.8125rem]">{holder ?? held.join(', ')}</span>
                        )
                    }
                    note={
                        held.length === 0 ? (
                            'Permissions come from roles'
                        ) : grant ? (
                            <>
                                holds <code className={cn(code, 'text-accent-foreground')}>{grant}</code>
                            </>
                        ) : held.length === 1 ? (
                            'Their role there'
                        ) : (
                            'Their roles there'
                        )
                    }
                    next={grant ? 'on' : breaksAt === 'answer' ? 'broken' : 'off'}
                    mend={breaksAt === 'answer' && mend}
                />
                <Station
                    nth={3}
                    off={!grant}
                    answer={grant ? 'yes' : 'no'}
                    mark={grant ? <Check /> : <X />}
                    title={<span className="font-heading text-lg tracking-[-0.03em]">{grant ? 'Yes' : 'No'}</span>}
                    note={<code className={code}>{permission}</code>}
                />
            </ol>

            <div className="flex flex-col gap-4">
                <p aria-live="polite" className="max-w-[72ch] text-[0.9375rem] leading-relaxed text-subtle-foreground">
                    <Because
                        grant={grant}
                        permission={permission}
                        holder={holder}
                        overPlatform={overPlatform}
                        held={held}
                        others={others.map((role) => role.displayName || role.name)}
                    />
                </p>
                {showCode && !grant && others[0] && (
                    <div className="flex max-w-3xl flex-col gap-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1">
                        <p className="text-sm leading-relaxed text-muted-foreground">
                            A role is given in your app's code: there is no button for it yet.{' '}
                            <span className="font-mono text-[0.8125rem] text-foreground">{others[0].name}</span> is the
                            one that allows this and the least beside it.
                        </p>
                        <CodeBlock
                            language="typescript"
                            code={[
                                "import { Role, User } from '@ottabase/ottaorm/models';",
                                '',
                                `const person = await User.find('${userId}');`,
                                `const role = await Role.first({ name: '${others[0].name}' });`,
                                'await person?.assignRole(',
                                "    String(role?.get('id')),",
                                '    undefined, // or the ID of whoever gives it',
                                `    '${place.organizationId}',`,
                                ');',
                            ].join('\n')}
                        />
                    </div>
                )}
            </div>
        </section>
    );
}

/** How many of the permissions in use a role covers. */
const reachOf = (role: RoleRecord, roles: RoleRecord[]) =>
    permissionCatalog(roles).filter((id) => grantFor(role.permissions ?? [], id)).length;

/** The answer in one sentence, for whoever reads instead of looks. */
function Because({
    grant,
    permission,
    holder,
    overPlatform,
    held,
    others,
}: {
    grant?: string;
    permission: string;
    holder?: string;
    overPlatform: boolean;
    held: string[];
    others: string[];
}) {
    if (grant) {
        return (
            <>
                <strong className="font-semibold text-foreground">Yes.</strong> The {holder} role
                {overPlatform && ', held over the whole platform,'} holds{' '}
                <code className={cn(code, 'text-accent-foreground')}>{grant}</code>
                {grant !== permission && (
                    <>
                        , which covers <code className={code}>{permission}</code>
                    </>
                )}
                .
            </>
        );
    }
    return (
        <>
            <strong className="font-semibold text-foreground">No.</strong>{' '}
            {held.length > 0 ? (
                <>
                    Nothing in the {held.join(' or ')} role covers <code className={code}>{permission}</code>.
                </>
            ) : (
                'They are on the team, but that is only their place. Nobody gave them permissions there.'
            )}{' '}
            <span className="text-muted-foreground">
                {others.length > 0 ? `Roles that do: ${others.join(', ')}.` : 'No role does.'}
            </span>
        </>
    );
}

const STEP_MS = 170;

/**
 * One stop on the line, and the piece of line that leaves it: whole, broken (with the way to mend it in the gap), or not
 * reached any more. Side by side where there is room, one under the other on a phone.
 */
function Station({
    nth,
    mark,
    title,
    note,
    next,
    mend,
    off,
    answer,
}: {
    nth: number;
    mark: ReactNode;
    title: ReactNode;
    note: ReactNode;
    next?: 'on' | 'broken' | 'off';
    mend?: ReactNode;
    /** The line does not come this far. */
    off?: boolean;
    answer?: 'yes' | 'no';
}) {
    return (
        <li
            className={cn(
                'relative flex min-w-0 gap-4 max-lg:pb-7 max-lg:last:pb-0 lg:flex-1 lg:flex-col lg:gap-3 lg:last:flex-none',
                mend && 'max-lg:pb-16',
            )}
        >
            <span
                aria-hidden="true"
                style={{ animationDelay: `${nth * STEP_MS}ms` }}
                className={cn(
                    'relative z-[1] flex size-9 shrink-0 items-center justify-center rounded-full border-2 bg-card motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-90 fill-mode-backwards [&_svg]:size-4',
                    nth === 0
                        ? 'border-foreground'
                        : off
                          ? 'border-dashed border-input text-muted-foreground'
                          : 'border-foreground',
                    answer === 'yes' &&
                        'border-primary bg-primary text-primary-foreground [&_svg]:size-5 [&_svg]:[stroke-width:3]',
                    answer === 'no' && 'border-solid border-smoke-line bg-smoke-soft text-smoke-text',
                )}
            >
                {mark}
            </span>
            {next && (
                <>
                    {/* Sideways */}
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 72 2"
                        preserveAspectRatio="none"
                        className={cn(
                            'absolute left-9 right-0 top-[17px] hidden h-0.5 w-[calc(100%-2.25rem)] lg:block',
                            next === 'on' && 'draw-in',
                        )}
                    >
                        <PieceOfLine next={next} nth={nth} x2={72} y2={1} />
                    </svg>
                    {/* Downwards */}
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 2 72"
                        preserveAspectRatio="none"
                        className={cn(
                            'absolute bottom-0 left-[17px] top-9 h-[calc(100%-2.25rem)] w-0.5 lg:hidden',
                            next === 'on' && 'draw-in',
                        )}
                    >
                        <PieceOfLine next={next} nth={nth} x2={1} y2={72} />
                    </svg>
                </>
            )}
            {mend && (
                <span className="absolute z-[1] bg-card motion-safe:animate-in motion-safe:fade-in fill-mode-backwards max-lg:bottom-5 max-lg:left-[3.25rem] lg:left-[calc(50%+1.125rem)] lg:top-[18px] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:px-2.5">
                    {mend}
                </span>
            )}
            <div className="flex min-w-0 flex-col gap-0.5 lg:pr-8">
                <span
                    className={cn(
                        'truncate text-[0.9375rem] font-semibold leading-snug',
                        off && !answer && 'text-muted-foreground',
                    )}
                >
                    {title}
                </span>
                <span className="text-[0.8125rem] leading-snug text-muted-foreground">{note}</span>
            </div>
        </li>
    );
}

function PieceOfLine({ next, nth, x2, y2 }: { next: 'on' | 'broken' | 'off'; nth: number; x2: number; y2: number }) {
    return (
        <line
            x1={x2 === 1 ? 1 : 0}
            y1={y2 === 1 ? 1 : 0}
            x2={x2}
            y2={y2}
            strokeWidth={2}
            className={next === 'on' ? 'stroke-foreground' : 'stroke-input'}
            strokeDasharray={next === 'on' ? undefined : '1.5 1.5'}
            style={next === 'on' ? { animationDelay: `${nth * STEP_MS}ms`, animationFillMode: 'backwards' } : undefined}
        />
    );
}
