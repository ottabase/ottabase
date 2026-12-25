import { AppMark } from '@/components/AppMark';
import { currentItemId, type MenuItemDto, type MenuRenderType } from '@ottabase/ottamenu';
import { MenuRenderer } from '@ottabase/ottamenu/render';
import { cn } from '@ottabase/ui';
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { PretendRoute, titleOf } from './PretendRoute';

export const RENDER_TYPES: Array<{ id: MenuRenderType; name: string; for: string }> = [
    { id: 'navbar', name: 'Bar', for: 'A header. Children open in a list.' },
    { id: 'mega', name: 'Mega', for: 'A header with a lot to show. Children open in columns.' },
    { id: 'flyout', name: 'Flyout', for: 'A header over a deep menu. Levels open beside each other.' },
    { id: 'sidebar', name: 'Side', for: 'A side or a drawer. Groups fold.' },
    { id: 'dropdown', name: 'Dropdown', for: 'Behind a button, like an account menu.' },
    { id: 'footer', name: 'Footer', for: 'One quiet line. Only the top level shows.' },
];

/**
 * A menu in the place it is made for, in a small window that works: its links go somewhere, and the marker follows.
 * `room` is the window's width, so a bar can be seen folding.
 */
export function MenuPreview({
    items,
    type,
    path,
    onGo,
    signedIn,
    room,
    className,
}: {
    items: MenuItemDto[];
    type: MenuRenderType;
    path: string;
    onGo: (path: string) => void;
    signedIn: boolean;
    room?: number;
    className?: string;
}) {
    const bar = type === 'navbar' || type === 'mega' || type === 'flyout';
    const frame = useRef<HTMLDivElement>(null);
    // Closed, a bar, a mega menu and a flyout are the same line: the first one with something in it opens by itself
    useEffect(() => {
        if (!bar) return;
        let tries = 0;
        const timer = setInterval(() => {
            const first = [...(frame.current?.querySelectorAll<HTMLElement>('[data-menu-trigger]') ?? [])].find(
                (node) => !node.closest('[inert]'),
            );
            if (first?.getAttribute('aria-expanded') === 'false') first.click();
            if (first || (tries += 1) > 20) clearInterval(timer);
        }, 80);
        return () => clearInterval(timer);
    }, [type, bar]);
    const here = items.find((item) => item.id === currentItemId(items, path));
    const menu = (
        <MenuRenderer
            menu={{ items }}
            type={type}
            options={{ isAuthenticated: signedIn, pathname: path, label: 'Preview' }}
        />
    );

    return (
        <PretendRoute path={path} onGo={onGo}>
            <div
                ref={frame}
                className={cn(
                    'mx-auto flex w-full flex-col overflow-hidden rounded-xl border bg-background text-foreground shadow-md transition-[max-width] duration-normal ease-theme',
                    className,
                )}
                style={{ maxWidth: room }}
            >
                <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
                    <AppMark className="size-5 shrink-0" />
                    <div className="min-w-0 flex-1">{bar && menu}</div>
                    {type === 'dropdown' ? <Account>{menu}</Account> : <Face signedIn={signedIn} />}
                </header>
                <div className="flex min-h-0 flex-1">
                    {type === 'sidebar' && (
                        <aside className="w-60 max-w-[62%] shrink-0 overflow-y-auto border-r bg-sidebar p-2.5">
                            {menu}
                        </aside>
                    )}
                    <main className="flex min-w-0 flex-1 flex-col gap-4 bg-card p-6 sm:p-8">
                        <p className="truncate font-mono text-xs text-muted-foreground">{path}</p>
                        <p
                            key={path}
                            className="truncate text-2xl font-semibold tracking-[-0.035em] duration-slow ease-theme animate-in fade-in-0"
                        >
                            {here && here.link === path ? here.name : titleOf(path)}
                        </p>
                        <span aria-hidden="true" className="flex flex-col gap-2.5 pt-1">
                            {['w-4/5', 'w-3/4', 'w-2/5'].map((width) => (
                                <span key={width} className={cn('h-2 rounded-full bg-secondary', width)} />
                            ))}
                        </span>
                    </main>
                </div>
                {type === 'footer' && <footer className="shrink-0 border-t px-6 py-5 sm:px-8">{menu}</footer>}
            </div>
        </PretendRoute>
    );
}

const Face = ({ signedIn }: { signedIn: boolean }) =>
    signedIn ? (
        <span
            aria-hidden="true"
            className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-medium"
        >
            M
        </span>
    ) : (
        <span aria-hidden="true" className="shrink-0 text-sm text-muted-foreground">
            Sign in
        </span>
    );

/** The dropdown draws no button of its own, so the window brings one. */
function Account({ children }: { children: React.ReactNode }) {
    const [open, setOpen] = useState(true);
    const id = useId();
    return (
        <div className="relative shrink-0">
            <button
                type="button"
                aria-expanded={open}
                aria-controls={id}
                onClick={() => setOpen((now) => !now)}
                className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:bg-secondary hover:text-foreground aria-expanded:text-foreground"
            >
                Account
                <ChevronDown
                    className={cn('size-3.5 transition-transform duration-normal ease-theme', open && 'rotate-180')}
                />
            </button>
            <div
                id={id}
                inert={!open}
                className={cn(
                    'absolute right-0 top-full z-10 w-max max-w-72 pt-2 [&>nav]:max-h-[22rem] transition duration-normal ease-theme',
                    !open && 'pointer-events-none -translate-y-1 opacity-0',
                )}
            >
                {children}
            </div>
        </div>
    );
}
