/**
 * State demo: a small app whose parts share atoms and nothing else, in a store of its own, and the atoms this site runs
 * on, live.
 */
import {
    appIdAtom,
    isAuthenticatedAtom,
    isLoadingAtom,
    languageAtom,
    scaleAtom,
    sidebarStateAtom,
    themeAtom,
    themeInfoAtom,
    userAtom,
    zoomAtom,
    type AppUser,
} from '@/ottabase/state/appState';
import { ProviderState } from '@ottabase/state';
import {
    Avatar,
    AvatarFallback,
    Button,
    Field,
    FieldLabel,
    Kbd,
    Progress,
    Slider,
    Spinner,
    Switch,
    ToggleGroup,
    ToggleGroupItem,
    cn,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { createStore, useAtom, useAtomValue } from 'jotai';
import { BookOpen, House, Settings, type LucideIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import {
    createContext,
    memo,
    useContext,
    useEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent,
    type ReactNode,
    type RefObject,
} from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

// ── One atom, two places ─────────────────────────────────────

const JANE: AppUser = { id: 'jane', name: 'Jane Austen', email: 'jane@example.com', role: 'admin' };
const WIDTH = { min: 60, max: 350, default: 250, scale: 0.6 };

const ShowRenders = createContext<RefObject<boolean>>({ current: false });

/** Lights a part's edge each time React runs it again, so it can be seen which parts a change reaches. */
function useLight<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    const on = useContext(ShowRenders);
    useEffect(() => {
        if (!on.current) return;
        ref.current?.animate(
            [{ boxShadow: 'inset 0 0 0 2px hsl(var(--info))' }, { boxShadow: 'inset 0 0 0 2px transparent' }],
            { duration: 600, easing: 'ease-out' },
        );
    });
    return ref;
}

const clampWidth = (width: number) => Math.max(WIDTH.min, Math.min(WIDTH.max, Math.round(width / 10) * 10));

const PanelSidebar = memo(function PanelSidebar() {
    const [sidebar, setSidebar] = useAtom(sidebarStateAtom);
    const ref = useLight<HTMLDivElement>();
    return (
        <div ref={ref} className="-m-3 flex flex-col gap-5 rounded-md p-3">
            <Field>
                <div className="flex items-baseline justify-between text-sm">
                    <FieldLabel id="state-width">Sidebar width</FieldLabel>
                    <span className="tabular-nums text-muted-foreground">{sidebar.width} px</span>
                </div>
                <Slider
                    aria-labelledby="state-width"
                    min={WIDTH.min}
                    max={WIDTH.max}
                    step={10}
                    disabled={!sidebar.isOpen || sidebar.isCollapsed}
                    value={[sidebar.width]}
                    onValueChange={([width]) => setSidebar({ ...sidebar, width })}
                />
            </Field>
            <label className="flex items-center justify-between text-sm font-medium">
                Open
                <Switch checked={sidebar.isOpen} onCheckedChange={(isOpen) => setSidebar({ ...sidebar, isOpen })} />
            </label>
            <label className="flex items-center justify-between text-sm font-medium">
                Icons only
                <Switch
                    checked={sidebar.isCollapsed}
                    disabled={!sidebar.isOpen}
                    onCheckedChange={(isCollapsed) => setSidebar({ ...sidebar, isCollapsed })}
                />
            </label>
        </div>
    );
});

const PanelUser = memo(function PanelUser() {
    const [user, setUser] = useAtom(userAtom);
    const [isLoading, setIsLoading] = useAtom(isLoadingAtom);
    const ref = useLight<HTMLDivElement>();
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    return (
        <div ref={ref} className="-m-3 flex flex-wrap gap-2 rounded-md p-3">
            <Button variant="outline" size="sm" onClick={() => setUser(user ? null : JANE)}>
                {user ? 'Sign Jane out' : 'Sign Jane in'}
            </Button>
            <Button
                variant="outline"
                size="sm"
                disabled={isLoading}
                onClick={() => {
                    setIsLoading(true);
                    timer.current = setTimeout(() => setIsLoading(false), 2000);
                }}
            >
                Start loading
            </Button>
        </div>
    );
});

const PLACES: { icon: LucideIcon; name: string }[] = [
    { icon: House, name: 'Home' },
    { icon: BookOpen, name: 'Library' },
    { icon: Settings, name: 'Settings' },
];

const AppSidebar = memo(function AppSidebar() {
    const [sidebar, setSidebar] = useAtom(sidebarStateAtom);
    const ref = useLight<HTMLElement>();
    const [dragging, setDragging] = useState(false);
    const start = useRef({ x: 0, width: 0 });
    const shown = !sidebar.isOpen ? 0 : sidebar.isCollapsed ? WIDTH.min : sidebar.width;
    const narrow = shown < 130;

    const resize = (width: number) => setSidebar({ ...sidebar, isCollapsed: false, width: clampWidth(width) });
    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, width: shown };
        setDragging(true);
    };
    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        if (dragging) resize(start.current.width + (event.clientX - start.current.x) / WIDTH.scale);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const by = { ArrowLeft: -10, ArrowRight: 10 }[event.key];
        if (!by) return;
        event.preventDefault();
        resize(shown + by);
    };

    return (
        <nav
            ref={ref}
            aria-label="Example app"
            inert={!sidebar.isOpen}
            style={{ width: shown * WIDTH.scale }}
            className={cn(
                'relative shrink-0 border-r bg-background',
                !sidebar.isOpen && 'border-r-0',
                !dragging && 'transition-[width] duration-slow ease-theme',
            )}
        >
            <ul className="flex flex-col gap-1 overflow-hidden p-1.5">
                {PLACES.map(({ icon: Icon, name }, index) => (
                    <li
                        key={name}
                        title={narrow ? name : undefined}
                        className={cn(
                            'flex h-8 items-center gap-2 overflow-hidden rounded-sm px-1.5 text-[0.8125rem] text-muted-foreground',
                            index === 0 && 'bg-accent font-medium text-accent-foreground',
                        )}
                    >
                        <Icon className="size-4 shrink-0" />
                        <span className={cn('truncate transition-opacity duration-fast', narrow && 'opacity-0')}>
                            {name}
                        </span>
                    </li>
                ))}
            </ul>
            <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Sidebar edge"
                aria-valuemin={WIDTH.min}
                aria-valuemax={WIDTH.max}
                aria-valuenow={shown}
                tabIndex={0}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => setDragging(false)}
                onPointerCancel={() => setDragging(false)}
                onKeyDown={onKeyDown}
                className="group absolute inset-y-0 -right-2 z-10 flex w-4 cursor-col-resize touch-none items-center justify-center rounded-sm"
            >
                <span
                    className={cn(
                        'h-10 w-1 rounded-full bg-input transition duration-fast ease-theme group-hover:bg-primary',
                        dragging && 'scale-y-125 bg-primary',
                    )}
                />
            </div>
        </nav>
    );
});

const AppHeader = memo(function AppHeader() {
    const user = useAtomValue(userAtom);
    const isLoading = useAtomValue(isLoadingAtom);
    const ref = useLight<HTMLElement>();
    return (
        <header ref={ref} className="relative flex h-12 items-center justify-between border-b px-4">
            <span className="text-sm font-semibold">Reading room</span>
            <span className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
                {user ? user.name : 'Signed out'}
                <Avatar className="size-6">
                    <AvatarFallback className="text-[0.625rem]">{user ? 'JA' : ''}</AvatarFallback>
                </Avatar>
            </span>
            {isLoading && (
                <Progress value={null} aria-label="Loading" className="absolute inset-x-0 -bottom-px h-0.5" />
            )}
        </header>
    );
});

const AppBody = memo(function AppBody() {
    const user = useAtomValue(userAtom);
    const ref = useLight<HTMLDivElement>();
    return (
        <div ref={ref} className="flex min-w-0 flex-1 flex-col gap-3 p-4">
            <p className="text-balance text-sm font-medium">
                {user ? 'Three books are waiting for you, Jane. You wrote two.' : 'Sign in to see your books.'}
            </p>
            {[72, 88, 54].map((width) => (
                <span
                    key={width}
                    style={{ width: `${width}%` }}
                    className={cn('h-2 rounded-full bg-muted transition-opacity duration-slow', !user && 'opacity-40')}
                />
            ))}
        </div>
    );
});

function TwoPlaces() {
    // The same atoms in a store of their own: signing Jane out here must not sign you out of the site
    const [store] = useState(() => {
        const own = createStore();
        own.set(userAtom, JANE);
        return own;
    });
    const [lights, setLights] = useState(false);
    const showRenders = useRef(false);

    return (
        <Stage
            title="One atom, two places"
            description="Drag the sidebar by its edge and the slider moves; move the slider and the sidebar follows. Neither knows the other is there."
            className="items-stretch"
            code={[
                "import { sidebarStateAtom } from '@/ottabase/state/appState';",
                '',
                'function Settings() {',
                '    const [sidebar, setSidebar] = useAtom(sidebarStateAtom);',
                '    return <Slider value={[sidebar.width]} onValueChange={([width]) => setSidebar({ ...sidebar, width })} />;',
                '}',
                '',
                'function Sidebar() {',
                '    const { width } = useAtomValue(sidebarStateAtom);',
                '    return <nav style={{ width }} />;',
                '}',
            ].join('\n')}
            controls={
                <StageControl label="Light up what re-renders" htmlFor="state-lights">
                    <Switch
                        id="state-lights"
                        checked={lights}
                        onCheckedChange={(on) => {
                            showRenders.current = on;
                            setLights(on);
                        }}
                    />
                </StageControl>
            }
        >
            <ProviderState store={store}>
                <ShowRenders.Provider value={showRenders}>
                    <div className="grid w-full items-start gap-x-14 gap-y-10 md:grid-cols-[16rem_minmax(0,1fr)]">
                        <div className="flex flex-col gap-8">
                            <PanelSidebar />
                            <PanelUser />
                        </div>
                        <div className="flex h-72 flex-col overflow-hidden rounded-xl border bg-card shadow-md">
                            <AppHeader />
                            <div className="flex min-h-0 flex-1">
                                <AppSidebar />
                                <AppBody />
                            </div>
                        </div>
                    </div>
                </ShowRenders.Provider>
            </ProviderState>
        </Stage>
    );
}

// ── The atoms this site runs on ──────────────────────────────

function Atom({
    name,
    value,
    about,
    children,
}: {
    name: string;
    value: ReactNode;
    about: ReactNode;
    children?: ReactNode;
}) {
    return (
        <li className="grid gap-x-8 gap-y-2 border-b px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="flex min-w-0 flex-col gap-0.5">
                <p className="flex flex-wrap items-baseline gap-x-3 font-mono text-[0.8125rem]">
                    <span className="text-muted-foreground">{name}</span>
                    {/* Keyed by the value, so a change is seen arriving */}
                    <span
                        key={String(value)}
                        className="font-medium duration-normal ease-theme motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1"
                    >
                        {value}
                    </span>
                </p>
                <p className="text-sm text-muted-foreground">{about}</p>
            </div>
            {children && <div className="flex items-center sm:min-h-9 sm:justify-end">{children}</div>}
        </li>
    );
}

const quote = (value: string | null | undefined) => (value ? `'${value}'` : 'null');

function ThisSite() {
    const theme = useAtomValue(themeAtom);
    const themeInfo = useAtomValue(themeInfoAtom);
    const user = useAtomValue(userAtom);
    const isAuthenticated = useAtomValue(isAuthenticatedAtom);
    const language = useAtomValue(languageAtom);
    const zoom = useAtomValue(zoomAtom);
    const appId = useAtomValue(appIdAtom);
    const [scale, setScale] = useAtom(scaleAtom);
    const [sidebar, setSidebar] = useAtom(sidebarStateAtom);
    const [isLoading, setIsLoading] = useAtom(isLoadingAtom);
    // next-themes decides between light and dark; the atom follows it
    const { setTheme } = useTheme();

    return (
        <Stage
            title="What this site keeps"
            description="The real ones. Change the text size or the mode and the whole page answers, this list included."
            bleed
            className="bg-card"
            code={[
                '// src/ottabase/state/appState.ts',
                "import { createAppState } from '@ottabase/state';",
                '',
                "const { appStateAtom, atoms, createAtom } = createAppState<AppUser>({ appName: 'My app' });",
                '',
                'export const { themeAtom, userAtom, sidebarStateAtom, scaleAtom } = atoms;',
            ].join('\n')}
        >
            <ul>
                <Atom name="scaleAtom" value={scale} about="Text size. Everything measured in rem grows with it.">
                    <ToggleGroup
                        type="single"
                        value={String(scale)}
                        onValueChange={(next) => next && setScale(Number(next))}
                        aria-label="Text size"
                    >
                        {[0.75, 1, 1.25, 1.5].map((size) => (
                            <ToggleGroupItem key={size} value={String(size)}>
                                {size * 100}%
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                </Atom>
                <Atom name="themeAtom" value={quote(theme)} about="Light or dark, kept in step with next-themes.">
                    <ToggleGroup
                        type="single"
                        value={theme}
                        onValueChange={(next) => next && setTheme(next)}
                        aria-label="Mode"
                    >
                        <ToggleGroupItem value="light">Light</ToggleGroupItem>
                        <ToggleGroupItem value="dark">Dark</ToggleGroupItem>
                    </ToggleGroup>
                </Atom>
                <Atom
                    name="sidebarStateAtom"
                    value={`{ width: ${sidebar.width}, isOpen: ${sidebar.isOpen}, isCollapsed: ${sidebar.isCollapsed} }`}
                    about="Kept in the browser. Change it, reload, and it is still what you left."
                >
                    <Slider
                        aria-label="Sidebar width kept by the site"
                        min={50}
                        max={350}
                        step={10}
                        value={[sidebar.width]}
                        onValueChange={([width]) => setSidebar({ ...sidebar, width })}
                        className="w-48"
                    />
                </Atom>
                <Atom name="isLoadingAtom" value={String(isLoading)} about="For work the whole app should know about.">
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={isLoading}
                        onClick={() => {
                            setIsLoading(true);
                            setTimeout(() => setIsLoading(false), 2000);
                        }}
                    >
                        {isLoading && <Spinner />}
                        Set it for two seconds
                    </Button>
                </Atom>
                <Atom
                    name="zoomAtom"
                    value={Math.round(zoom * 100) / 100}
                    about="The browser's own zoom, read as it changes."
                >
                    <span className="flex items-center gap-1.5 text-sm text-muted-foreground pointer-coarse:hidden">
                        <Kbd>Ctrl</Kbd>
                        <Kbd>+</Kbd>
                        or
                        <Kbd>−</Kbd>
                    </span>
                </Atom>
                <Atom name="languageAtom" value={quote(language)} about="Follows the language you read in.">
                    <Link to="/demo/i18n" className="text-sm font-medium">
                        <span className="link-line">Change it in Languages</span>
                    </Link>
                </Atom>
                <Atom
                    name="userAtom"
                    value={user ? `{ name: ${quote(user.name)}, role: ${quote(user.role)} }` : 'null'}
                    about={`Filled from the session. isAuthenticatedAtom is ${isAuthenticated}.`}
                />
                <Atom
                    name="themeInfoAtom"
                    value={`{ name: ${quote(themeInfo.name)} }`}
                    about="The brand this page is wearing, chosen by whoever runs the site."
                />
                <Atom name="appIdAtom" value={quote(appId)} about="Goes along with every request to the API." />
            </ul>
        </Stage>
    );
}

export function StateDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="What more than one part of an app needs to know, in one place. Read it anywhere, write it anywhere, and only the parts that read it move." />
            <TwoPlaces />
            <ThisSite />
            <Facts
                items={[
                    {
                        title: 'One object underneath',
                        text: 'appStateAtom holds everything. Each small atom reads and writes one key of it.',
                    },
                    {
                        title: 'Only readers move',
                        text: 'Widening the sidebar never touches the header. Turn on the lights above to see it.',
                    },
                    {
                        title: 'Outside React too',
                        text: 'globalStore.get(userAtom) works in plain code. The API client reads the app and the workspace that way.',
                    },
                    {
                        title: 'Another store, same atoms',
                        text: 'The little app above has a store of its own, so signing Jane out leaves you signed in. Handy for previews and tests.',
                    },
                    {
                        title: 'What outlives a reload',
                        text: 'Text size, sidebar, language and mode stay in the browser. The person comes back with the session.',
                    },
                    {
                        title: 'Room for yours',
                        text: 'It is Jotai: put atom() next to these for anything only your app needs.',
                    },
                ]}
            />
        </div>
    );
}
