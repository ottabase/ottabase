import { useDemoMode } from '@/hooks/useDemoMode'; // otta:only demo
import { isAdminUser, useSession } from '@/lib/auth';
import { MEDIA_LIBRARY_ENABLED, PACKAGE_ACCOUNT_LINKS } from '@/ottabase/config';
import { PACKAGES_ENABLED } from '@/ottabase/config'; // otta:only ottablog
import { PRO_PACKAGE_KEYS } from '@/pages/demo/pro/proPackages'; // otta:only demo
import type { PackageIcon } from '@ottabase/kernel/client';
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import { hasGrantedPermission } from '@ottabase/utils/permissions'; // otta:only ottablog
import { getInitials } from '@ottabase/utils/string';
import { Link, useNavigate } from '@tanstack/react-router';
import {
    ChevronsUpDown,
    Images,
    LockKeyhole,
    LogIn,
    LogOut,
    MonitorSmartphone,
    ShieldCheck,
    UserRound,
} from 'lucide-react';
import { PenLine } from 'lucide-react'; // otta:only ottablog
import { Fragment, memo, useCallback, useMemo, useState } from 'react';

/**
 * The account menu: Sign in and Create account when anonymous, every signed-in destination when signed in,
 * so the top nav stays visitor-facing. Packages add their pages through a `menu` entry in their
 * client descriptor (`PACKAGE_ACCOUNT_LINKS`). The layout renders it in the first chrome it has,
 * as `accountPlacement` from @ottabase/ottalayout decides: the header, the sidebar, the drawer
 * (as `AccountLinks`) or a floating button.
 */

interface AccountLink {
    to: string;
    label: string;
    icon: PackageIcon;
    /** An Ottabase Pro package's page, marked as such on a public demo. */
    pro?: boolean;
}

/** The signed-in destinations, in groups: the person's own pages, then the work surfaces. */
export function useAccountLinks(): AccountLink[][] {
    const { user } = useSession();
    const demo = useDemoMode(); // otta:only demo
    return useMemo(
        () =>
            accountLinks(
                user,
                demo.enabled, // otta:only demo
            ),
        [
            user,
            demo.enabled, // otta:only demo
        ],
    );
}

function accountLinks(
    user: ReturnType<typeof useSession>['user'],
    publicDemo: boolean, // otta:only demo
): AccountLink[][] {
    const own: AccountLink[] = [
        { to: '/profile', label: 'Profile', icon: UserRound },
        { to: '/security', label: 'Security', icon: LockKeyhole },
        { to: '/sessions', label: 'Sessions', icon: MonitorSmartphone },
        ...(MEDIA_LIBRARY_ENABLED ? [{ to: '/media-library', label: 'Your files', icon: Images }] : []),
        ...PACKAGE_ACCOUNT_LINKS.map((link) => ({
            to: link.path,
            label: link.title,
            icon: link.icon,
            pro: publicDemo && PRO_PACKAGE_KEYS.has(link.pkg), // otta:only demo
        })),
    ];
    const work: AccountLink[] = [
        // otta:begin ottablog
        ...(PACKAGES_ENABLED.ottablog && hasGrantedPermission(user?.permissions, 'posts:update')
            ? [{ to: '/studio', label: 'Studio', icon: PenLine }]
            : []),
        // otta:end ottablog
        ...(isAdminUser(user) ? [{ to: '/admin', label: 'Admin', icon: ShieldCheck }] : []),
    ];
    return [own, work].filter((group) => group.length > 0);
}

function ProMark() {
    return <span className="ml-auto text-xs font-medium text-muted-foreground">Pro</span>;
}

/** Sign out behind a confirmation: `ask` opens it, `dialog` renders it; `onDone` runs once signed out. */
function useLogout(onDone?: () => void) {
    const { logout } = useSession();
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const confirm = useCallback(() => {
        setOpen(false);
        logout();
        onDone?.();
        navigate({ to: '/' });
    }, [logout, navigate, onDone]);
    const dialog = (
        <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title="Sign out?"
            description="Only on this device. Your other sessions stay signed in."
            secondaryActionText="Cancel"
            primaryActionText="Sign out"
            onConfirm={confirm}
        />
    );
    return { ask: () => setOpen(true), dialog };
}

function UserAvatar({ className }: { className: string }) {
    const { user } = useSession();
    return (
        <Avatar className={className}>
            {user?.image && <AvatarImage src={user.image} />}
            <AvatarFallback className="text-xs">{getInitials(user?.name || user?.email, '?')}</AvatarFallback>
        </Avatar>
    );
}

/**
 * - `header`: avatar and name in the header; `compact` is the avatar alone, for the minimal header.
 * - `sidebar`: a full-width row at the foot of the sidebar, opening upwards.
 * - `floating`: an avatar button pinned to the top-right corner of a layout with no chrome.
 */
export type AccountMenuVariant = 'header' | 'compact' | 'sidebar' | 'floating';

export const AccountMenu = memo(function AccountMenu({ variant = 'header' }: { variant?: AccountMenuVariant }) {
    const { isAuthenticated, user } = useSession();
    const groups = useAccountLinks();
    const logout = useLogout();

    if (!isAuthenticated) {
        if (variant === 'sidebar' || variant === 'floating') {
            return (
                <Button
                    asChild
                    variant="default"
                    size="sm"
                    className={variant === 'sidebar' ? 'md:w-full' : 'shadow-md'}
                >
                    <Link to="/login" className="flex items-center gap-2">
                        <LogIn className="h-4 w-4" />
                        Sign in
                    </Link>
                </Button>
            );
        }
        return (
            <div className={`flex items-center gap-1.5 ${variant === 'compact' ? '' : 'ml-1'}`}>
                {/* On a phone Sign in stands alone: its page leads on to a new account */}
                <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                    <Link to="/register">Create account</Link>
                </Button>
                <Button asChild variant="default" size="sm">
                    <Link to="/login">Sign in</Link>
                </Button>
            </div>
        );
    }

    const who = user?.name || user?.email;
    // On a narrow header only the avatar is left, and its two letters are nobody's name
    const label = who ? `Account menu, ${who}` : 'Account menu';
    const trigger =
        variant === 'sidebar' ? (
            <Button
                variant="ghost"
                size="sm"
                className="h-auto gap-2.5 px-2 py-2 md:w-full md:justify-start"
                aria-label={label}
            >
                <UserAvatar className="h-7 w-7 ring-1 ring-border" />
                {/* The sidebar is a strip on narrow screens: the avatar alone, the name from md up */}
                <span className="hidden min-w-0 flex-1 truncate text-left text-sm font-medium md:inline">{who}</span>
                <ChevronsUpDown className="hidden h-4 w-4 shrink-0 text-muted-foreground md:block" />
            </Button>
        ) : variant === 'floating' ? (
            <Button
                variant="outline"
                size="sm"
                className="h-10 w-10 rounded-full bg-background/95 p-0 shadow-md backdrop-blur-sm"
                aria-label={label}
                data-icon-tip=""
            >
                <UserAvatar className="h-8 w-8" />
            </Button>
        ) : (
            <Button
                variant="ghost"
                size="sm"
                className="flex items-center gap-2"
                aria-label={label}
                data-icon-tip={variant === 'compact' ? '' : undefined}
            >
                <UserAvatar className="h-6 w-6 ring-1 ring-border" />
                {/* The avatar identifies the user on narrow headers; the name returns from lg up */}
                {variant === 'header' && <span className="hidden max-w-[10rem] truncate lg:inline">{who}</span>}
            </Button>
        );

    return (
        <>
            <div className={variant === 'header' ? 'ml-1 flex items-center' : 'flex'}>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
                    <DropdownMenuContent
                        align={variant === 'sidebar' ? 'start' : 'end'}
                        side={variant === 'sidebar' ? 'top' : 'bottom'}
                        className="w-60"
                    >
                        <DropdownMenuLabel className="truncate text-sm font-semibold text-foreground">
                            {who}
                        </DropdownMenuLabel>
                        {groups.map((group, index) => (
                            <Fragment key={index}>
                                <DropdownMenuSeparator />
                                {group.map((link) => (
                                    <DropdownMenuItem key={link.to} asChild>
                                        <Link to={link.to}>
                                            <link.icon className="draw-line" />
                                            {link.label}
                                            {link.pro ? <ProMark /> : null}
                                        </Link>
                                    </DropdownMenuItem>
                                ))}
                            </Fragment>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={logout.ask}>
                            <LogOut />
                            Sign out
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
            {logout.dialog}
        </>
    );
});

const LIST_ITEM =
    'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-subtle-foreground transition duration-fast ease-theme hover:bg-muted hover:text-foreground [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0';

/** The same destinations as a plain list, for the drawer: it already is a menu. */
export function AccountLinks({ onNavigate }: { onNavigate?: () => void }) {
    const { isAuthenticated, user } = useSession();
    const groups = useAccountLinks();
    const logout = useLogout(onNavigate);

    if (!isAuthenticated) {
        return (
            <div className="flex flex-col gap-2">
                <Button asChild variant="default" size="sm">
                    <Link to="/login" onClick={onNavigate} className="flex items-center gap-2">
                        <LogIn className="h-4 w-4" />
                        Sign in
                    </Link>
                </Button>
                <Button asChild variant="ghost" size="sm">
                    <Link to="/register" onClick={onNavigate}>
                        Create account
                    </Link>
                </Button>
            </div>
        );
    }

    return (
        <>
            <div className="flex items-center gap-2.5 px-2.5 pb-2">
                <UserAvatar className="h-7 w-7 ring-1 ring-border" />
                <span className="min-w-0 truncate text-sm font-medium">{user?.name || user?.email}</span>
            </div>
            <nav aria-label="Account" className="flex flex-col gap-0.5">
                {groups.flat().map((link) => (
                    <Link key={link.to} to={link.to} onClick={onNavigate} className={LIST_ITEM}>
                        <link.icon />
                        {link.label}
                        {link.pro ? <ProMark /> : null}
                    </Link>
                ))}
                <button type="button" onClick={logout.ask} className={LIST_ITEM}>
                    <LogOut />
                    Sign out
                </button>
            </nav>
            {logout.dialog}
        </>
    );
}
