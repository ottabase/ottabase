import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    session: { isAuthenticated: false, isInitialized: true },
    signInWithProvider: vi.fn(),
    rememberReturnPath: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ useSession: () => mocks.session }));
vi.mock('@/lib/auth-api', () => ({ signInWithProvider: mocks.signInWithProvider }));
vi.mock('@/lib/auth-redirect', () => ({ rememberReturnPath: mocks.rememberReturnPath }));
vi.mock('@/components/RouteLoadingFallback', () => ({ RouteLoadingFallback: () => <div>loading</div> }));
vi.mock('@ottabase/ottaorm/client', () => ({
    useApiQuery: () => ({ data: { socialProviders: [{ id: 'github', name: 'GitHub' }] } }),
}));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children, onClick, className }: any) => (
        <a
            href={to}
            className={className}
            onClick={(event) => {
                event.preventDefault();
                onClick?.(event);
            }}
        >
            {children}
        </a>
    ),
}));

import { DemoAccountButton, DemoAccountGate, DemoAccountNote, useDemoGate } from '../DemoAccountGate';
import { DEMO_ACCOUNT_GATES } from '../demoAccountGates';

const gate = DEMO_ACCOUNT_GATES['/demo/cloudflare/realtime'];

/** A page behind the gate, as the demos write it: the same page for everybody, its one paid button aside. */
function Page() {
    const locked = useDemoGate();
    return (
        <div>
            <p>the realtime demo</p>
            <DemoAccountNote />
            {locked ? (
                <DemoAccountButton>Create a free account</DemoAccountButton>
            ) : (
                <button type="button">Connect</button>
            )}
        </div>
    );
}

function renderGate() {
    return render(
        <DemoAccountGate gate={gate}>
            <Page />
        </DemoAccountGate>,
    );
}

describe('DemoAccountGate', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.session.isAuthenticated = false;
        mocks.session.isInitialized = true;
        mocks.signInWithProvider.mockResolvedValue({ success: true });
    });

    it('asks nothing of a signed-in visitor', () => {
        mocks.session.isAuthenticated = true;
        renderGate();
        expect(screen.getByText('the realtime demo')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Connect' })).toBeInTheDocument();
        expect(screen.queryByText(/free account/)).toBeNull();
    });

    it('shows a visitor without an account the page itself, and says which part needs one', () => {
        renderGate();

        expect(screen.getByText('the realtime demo')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
        expect(screen.getByText(`${gate.because}, so it asks for a free account.`)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Create a free account' })).toHaveAttribute('href', '/register');
    });

    it('remembers this page before sending the visitor to sign up or sign in', () => {
        renderGate();

        fireEvent.click(screen.getByRole('link', { name: 'Create a free account' }));
        fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));

        expect(mocks.rememberReturnPath).toHaveBeenCalledTimes(2);
    });

    it('signs in with a configured provider and comes back to this page', () => {
        window.history.replaceState(null, '', '/demo/cloudflare/realtime');
        renderGate();

        fireEvent.click(screen.getByRole('button', { name: 'Continue with GitHub' }));

        expect(mocks.signInWithProvider).toHaveBeenCalledWith('github', { redirectTo: '/demo/cloudflare/realtime' });
    });

    it('waits for the session before deciding', () => {
        mocks.session.isInitialized = false;
        renderGate();
        expect(screen.getByText('loading')).toBeInTheDocument();
        expect(screen.queryByText('the realtime demo')).toBeNull();
    });
});
