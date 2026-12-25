import { RouteLoadingFallback } from '@/components/RouteLoadingFallback';
import { useSession } from '@/lib/auth';
import { signInWithProvider } from '@/lib/auth-api';
import { rememberReturnPath } from '@/lib/auth-redirect';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { Button } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react';
import type { DemoAccountGate as DemoAccountGateConfig } from './demoAccountGates';

interface AuthConfig {
    socialProviders: { id: string; name: string }[];
}

const Gate = createContext<DemoAccountGateConfig | null>(null);

/**
 * Around a demo with a part that needs an account. The page is shown to everybody: it reads `useDemoGate` and, for a
 * visitor without one, works on a sample, sends nothing and puts a `DemoAccountButton` where the real thing would start.
 * A UX affordance only: the worker routes behind these demos require a session on their own.
 */
export function DemoAccountGate({ gate, children }: { gate: DemoAccountGateConfig; children: ReactNode }) {
    const { isAuthenticated, isInitialized } = useSession();
    // Not before it is known: a page that takes a visitor for a member would ask the server and be refused
    if (!isInitialized) return <RouteLoadingFallback />;
    return <Gate.Provider value={isAuthenticated ? null : gate}>{children}</Gate.Provider>;
}

/** What this page asks an account for, or null for somebody who has one. */
export const useDemoGate = () => useContext(Gate);

/** The button that would start the real thing, for a visitor without an account: it says so, and leads back here. */
export function DemoAccountButton({ children, ...props }: Omit<ComponentProps<typeof Button>, 'asChild'>) {
    return (
        <Button asChild {...props}>
            <Link to="/register" onClick={() => rememberReturnPath()}>
                {children}
            </Link>
        </Button>
    );
}

/** Under the header: why one part of the page asks for an account, and the ways to have one. Nothing for a member. */
export function DemoAccountNote({ children }: { children?: ReactNode }) {
    const gate = useDemoGate();
    if (!gate) return null;
    return <AccountNote gate={gate}>{children}</AccountNote>;
}

function AccountNote({ gate, children }: { gate: DemoAccountGateConfig; children?: ReactNode }) {
    const [pending, setPending] = useState<string | null>(null);
    const { data: authConfig } = useApiQuery<AuthConfig>({
        queryKey: ['auth-config'],
        endpoint: '/api/auth/config',
        queryOptions: { staleTime: Infinity, meta: { errorPresentation: 'silent' } },
    });

    const continueWith = async (providerId: string) => {
        setPending(providerId);
        const result = await signInWithProvider(providerId, {
            redirectTo: window.location.pathname + window.location.search,
        });
        if (!result.success) setPending(null);
    };

    return (
        <div className="-mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-y py-4">
            <p className="max-w-[62ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">{gate.because}, so it asks for a free account.</span> The
                rest of this page works without one, and you come back to it.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                {children}
                {authConfig?.socialProviders?.map((provider) => (
                    <Button
                        key={provider.id}
                        variant="outline"
                        size="sm"
                        loading={pending === provider.id}
                        disabled={pending !== null}
                        onClick={() => void continueWith(provider.id)}
                    >
                        Continue with {provider.name}
                    </Button>
                ))}
                <span className="text-muted-foreground">
                    Have one?{' '}
                    <Link
                        to="/login"
                        onClick={() => rememberReturnPath()}
                        className="link-line font-medium text-foreground"
                    >
                        Sign in
                    </Link>
                </span>
            </div>
        </div>
    );
}
