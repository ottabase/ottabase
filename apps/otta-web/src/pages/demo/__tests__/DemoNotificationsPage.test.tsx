import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ api: vi.fn(), session: { current: {} as object } }));

/** The browser's socket, with the server's side of it in the test's hands. The realtime client on top is the real one. */
class FakeSocket extends EventTarget {
    static OPEN = 1;
    static opened: FakeSocket[] = [];
    readyState = 0;
    sent: Array<{ type: string; channel?: string }> = [];
    constructor(readonly url: string) {
        super();
        FakeSocket.opened.push(this);
    }
    send(message: string) {
        this.sent.push(JSON.parse(message));
    }
    close = vi.fn();
    open() {
        this.readyState = FakeSocket.OPEN;
        this.dispatchEvent(new Event('open'));
    }
    deliver(channel: string, data: unknown) {
        const message = { type: 'message', channel, event: 'notification', data, timestamp: Date.now() };
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
    }
}

vi.mock('@/lib/api', () => ({ api: h.api }));
vi.mock('@/lib/auth', () => ({ useSession: () => h.session.current }));
vi.mock('../DemoPageHeader', () => ({ DemoPageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock('../Stage', () => ({
    Stage: ({ description, children, controls }: Record<string, ReactNode>) => (
        <section>
            <p>{description}</p>
            {children}
            {controls}
        </section>
    ),
    StageControl: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    Facts: () => null,
}));
vi.mock('@tanstack/react-router', () => ({
    Link: ({
        to,
        params: _params,
        children,
        ...props
    }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; params?: unknown }) => (
        <a href={to} {...props}>
            {children}
        </a>
    ),
}));

import { DemoNotificationsPage } from '../notifications/DemoNotificationsPage';

const sendOne = () =>
    act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Send it to me' }));
    });
const received = () => within(screen.getByRole('list', { name: 'Received' })).getAllByRole('listitem');

describe('DemoNotificationsPage', () => {
    beforeEach(() => {
        h.api.mockReset().mockResolvedValue({ success: true });
        FakeSocket.opened = [];
        vi.stubGlobal('WebSocket', FakeSocket);
        h.session.current = { isAuthenticated: false, isInitialized: true };
        Element.prototype.animate ??= vi.fn();
    });
    afterEach(() => vi.unstubAllGlobals());

    it('stays in the tab for a visitor, says so, and asks the server for nothing', async () => {
        render(<DemoNotificationsPage />);
        expect(screen.getByText(/You are signed out, so it stays in this tab/)).toBeTruthy();
        await sendOne();
        expect(received()).toHaveLength(1);
        expect(received()[0].textContent).toContain('Your order is on its way');
        expect(h.api).not.toHaveBeenCalled();
        expect(FakeSocket.opened).toHaveLength(0);
    });

    it('goes through the server for a signed-in person, on a channel of their own, and shows what comes back', async () => {
        h.session.current = {
            isAuthenticated: true,
            isInitialized: true,
            user: { id: 'u1', email: 'ada@example.com' },
        };
        const { unmount } = render(<DemoNotificationsPage />);
        const [socket] = FakeSocket.opened;
        act(() => socket.open());
        await sendOne();
        expect(socket.sent).toContainEqual(expect.objectContaining({ channel: 'notification:user:u1' }));
        const [path, init] = h.api.mock.calls[0];
        expect(path).toBe('/api/cloudflare/realtime/broadcast');
        expect(init.body).toMatchObject({ channels: ['notification:user:u1'], event: 'notification' });
        // Sent is not received: it shows once the socket brings it
        expect(screen.queryByRole('list', { name: 'Received' })).toBeNull();

        act(() => socket.deliver('notification:user:u1', init.body.data));
        act(() => socket.deliver('notification:user:u1', init.body.data));
        expect(received()).toHaveLength(1);

        unmount();
        expect(socket.close).toHaveBeenCalled();
    });

    it('says when the server refused it', async () => {
        h.session.current = {
            isAuthenticated: true,
            isInitialized: true,
            user: { id: 'u1', email: 'ada@example.com' },
        };
        h.api.mockRejectedValue(new Error('Too many requests'));
        render(<DemoNotificationsPage />);
        const [socket] = FakeSocket.opened;
        act(() => socket.open());
        await sendOne();
        expect(screen.getByRole('alert').textContent).toBe('Too many requests');
    });

    it('marks one as read, then all', async () => {
        render(<DemoNotificationsPage />);
        await sendOne();
        await sendOne();
        expect(screen.getByLabelText('2 unread')).toBeTruthy();
        fireEvent.click(within(received()[1]).getByRole('button', { name: 'Mark as read' }));
        expect(screen.getByLabelText('1 unread')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
        expect(screen.queryByLabelText(/unread$/)).toBeNull();
    });
});
