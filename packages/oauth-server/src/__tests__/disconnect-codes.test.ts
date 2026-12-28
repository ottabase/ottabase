// Disconnecting an app from the connected apps page must withdraw everything the person granted
// it: the tokens AND any authorization code issued but not yet exchanged. Otherwise the app
// exchanges the kept code (within the code lifetime) and is connected again without consent.
// Real router and handlers over in-memory SQLite (harness.ts); the clock is the test's.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthCode } from '../ottaorm-models/OAuthCode';
import { OAuthToken } from '../ottaorm-models/OAuthToken';
import {
    authorize,
    authorizeParams,
    closeDatabase,
    connect,
    decide,
    ENV,
    exchange,
    makeServer,
    openDatabase,
    ORIGIN,
    pkcePair,
    refresh,
    register,
    type Harness,
} from './harness';

beforeEach(openDatabase);
afterEach(() => {
    vi.restoreAllMocks();
    closeDatabase();
});

const disconnect = (h: Harness, clientId: string) =>
    h.call(new Request(`${ORIGIN}/api/oauth/connections/${encodeURIComponent(clientId)}`, { method: 'DELETE' }));

async function connections(h: Harness) {
    const response = await h.call(new Request(`${ORIGIN}/api/oauth/connections`));
    return ((await response.json()) as { data: Array<{ clientId: string }> }).data;
}

/** A fresh consent for an already registered client; the code is kept, not exchanged. */
async function pendingCode(h: Harness, clientId: string, redirect_uri: string) {
    const { verifier, challenge } = await pkcePair();
    const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
    return { client_id: clientId, code, redirect_uri, code_verifier: verifier };
}

async function liveFor(userId: string, clientId: string, now: number) {
    return (await OAuthToken.liveForUser('app', userId, now)).filter((t) => t.clientId === clientId);
}

describe('disconnect withdraws unexchanged authorization codes', () => {
    it('control: without a disconnect, a second consent code exchanges', async () => {
        const h = makeServer();
        const { client } = await connect(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        h.clock.now += 30_000;
        const issued = await exchange(h, kept);
        expect(issued.response.status).toBe(200);
        expect((await connections(h)).map((c) => c.clientId)).toEqual([client.client_id]);
    });

    it('refuses a code issued before the disconnect and exchanged after it (within its lifetime)', async () => {
        const h = makeServer();
        const { client, tokens } = await connect(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);

        h.clock.now += 10_000;
        const removed = await disconnect(h, client.client_id);
        expect(removed.status).toBe(200);
        expect(await h.server.verify(ENV, tokens.access_token)).toBeNull();
        expect(await connections(h)).toEqual([]);

        h.clock.now += 10_000; // still inside the 60 s code lifetime
        const replay = await exchange(h, kept);
        expect(replay.response.status).toBe(400);
        expect(replay.body.error).toBe('invalid_grant');
        expect(replay.body.access_token).toBeUndefined();
        expect(await connections(h)).toEqual([]);
        expect(await liveFor('u-1', client.client_id, h.clock.now)).toEqual([]);
    });

    it('refuses every pending code of that app, not just the latest', async () => {
        const h = makeServer();
        const { client } = await connect(h);
        const first = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        const second = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        await disconnect(h, client.client_id);
        for (const kept of [first, second]) {
            const replay = await exchange(h, kept);
            expect(replay.body.error).toBe('invalid_grant');
        }
        expect(await connections(h)).toEqual([]);
    });

    it('refuses a pending code even when the app had no live token yet (consented, not yet exchanged)', async () => {
        const h = makeServer();
        const client = await register(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        expect((await disconnect(h, client.client_id)).status).toBe(200);
        const replay = await exchange(h, kept);
        expect(replay.body.error).toBe('invalid_grant');
        expect(await connections(h)).toEqual([]);
    });

    it("control: leaves another person's code and the person's code for another app alone", async () => {
        const h = makeServer();
        const { client } = await connect(h);
        const other = await register(h, ['https://other.example/cb'], 'Other');
        const mineForOther = await pendingCode(h, other.client_id, other.redirect_uris[0]);
        h.state.session = { userId: 'u-2', organizations: [{ id: 'org-1', name: 'Acme' }] };
        const theirs = await pendingCode(h, client.client_id, client.redirect_uris[0]);

        h.state.session = { userId: 'u-1', organizations: [{ id: 'org-1', name: 'Acme' }] };
        expect((await disconnect(h, client.client_id)).status).toBe(200);

        expect((await exchange(h, theirs)).response.status).toBe(200);
        expect((await exchange(h, mineForOther)).response.status).toBe(200);
    });
});

describe('disconnect racing an exchange', () => {
    it('race A: disconnect lands after the code is read, before the guarded write', async () => {
        const h = makeServer();
        const { client } = await connect(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        const markUsed = OAuthCode.markUsed.bind(OAuthCode);
        vi.spyOn(OAuthCode, 'markUsed').mockImplementationOnce(async (...args) => {
            expect((await disconnect(h, client.client_id)).status).toBe(200);
            return markUsed(...args);
        });
        const raced = await exchange(h, kept);
        if (raced.body.access_token) expect(await h.server.verify(ENV, raced.body.access_token)).toBeNull();
        expect(await liveFor('u-1', client.client_id, h.clock.now)).toEqual([]);
        expect(await connections(h)).toEqual([]);
    });

    it('race B: disconnect lands after the guarded write, before the token insert', async () => {
        const h = makeServer();
        const { client } = await connect(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        const issue = OAuthToken.issue.bind(OAuthToken);
        vi.spyOn(OAuthToken, 'issue').mockImplementationOnce(async (...args) => {
            expect((await disconnect(h, client.client_id)).status).toBe(200);
            return issue(...args);
        });
        const raced = await exchange(h, kept);
        if (raced.body.access_token) expect(await h.server.verify(ENV, raced.body.access_token)).toBeNull();
        expect(await liveFor('u-1', client.client_id, h.clock.now)).toEqual([]);
        expect(await connections(h)).toEqual([]);
    });

    it('control: a disconnect landing inside a refresh (after rotation, before insert) is caught', async () => {
        const h = makeServer();
        const { client, tokens } = await connect(h);
        const issue = OAuthToken.issue.bind(OAuthToken);
        vi.spyOn(OAuthToken, 'issue').mockImplementationOnce(async (...args) => {
            expect((await disconnect(h, client.client_id)).status).toBe(200);
            return issue(...args);
        });
        const raced = await refresh(h, { client_id: client.client_id, refresh_token: tokens.refresh_token });
        expect(raced.body.error).toBe('invalid_grant');
        expect(await liveFor('u-1', client.client_id, h.clock.now)).toEqual([]);
    });
});

describe('the order: codes first, then tokens', () => {
    // An exchange that runs from start to end between the two steps must not come out with a live pair
    it.each(['disconnect', 'new password'] as const)('%s: an exchange between the two steps fails', async (how) => {
        const h = makeServer();
        const { client } = await connect(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        let between: Awaited<ReturnType<typeof exchange>> | undefined;
        const step = how === 'disconnect' ? 'revokeForClient' : 'revokeForUser';
        const revoke = (OAuthToken as any)[step].bind(OAuthToken);
        vi.spyOn(OAuthToken as any, step).mockImplementationOnce(async (...args: unknown[]) => {
            const revoked = await revoke(...args);
            between = await exchange(h, kept);
            return revoked;
        });
        if (how === 'disconnect') await disconnect(h, client.client_id);
        else await h.server.revokeAllForUser(ENV, 'u-1', 'password-reset');
        expect(between?.body.error).toBe('invalid_grant');
        expect(await liveFor('u-1', client.client_id, h.clock.now)).toEqual([]);
    });
});

describe('a consent under way when access ends', () => {
    /** The session answers once more after `then` ran, as when the client's metadata took its time. */
    async function consentWhile(then: (h: Harness) => Promise<void> | void) {
        let asked = 0;
        const h: Harness = makeServer({
            resolveSession: async () => {
                if (++asked === 2) await then(h);
                return h.state.session;
            },
        });
        const client = await register(h);
        const { challenge } = await pkcePair();
        const input = { client_id: client.client_id, redirect_uri: client.redirect_uris[0], code_challenge: challenge };
        const issue = vi.spyOn(OAuthCode, 'issue');
        const response = await decide(h, authorizeParams(input));
        return { h, response, issue };
    }

    it.each([
        ['the person was signed out', null],
        ['someone else is signed in', { userId: 'u-2', organizations: [{ id: 'org-1', name: 'Acme' }] }],
        ['the person left the organization', { userId: 'u-1', organizations: [] }],
    ])('gives no code when %s meanwhile, and leaves none behind', async (_what, session) => {
        const { response, issue } = await consentWhile((h) => {
            h.state.session = session;
        });
        expect(response.status).toBe(401);
        expect(await response.text()).not.toContain('code=');
        expect(issue).toHaveBeenCalledTimes(1);
        expect(await OAuthCode.count({ appId: 'app' })).toBe(0);
    });

    it('gives no code when the second look fails', async () => {
        const { response } = await consentWhile(() => {
            throw new Error('D1 is away');
        }).catch((error: Error) => ({ response: new Response(error.message, { status: 500 }) }));
        expect(response.status).toBe(500);
        expect(await response.text()).not.toContain('code=');
    });

    it('control: nothing happened meanwhile, so the code comes', async () => {
        const { response } = await consentWhile(() => undefined);
        expect(response.status).toBe(200);
        expect(await OAuthCode.count({ appId: 'app' })).toBe(1);
    });
});

describe('a client that is no longer registered', () => {
    // No route deletes a client; a platform admin can remove its row in the database editor. Its
    // pending codes and refresh tokens go with it.
    async function goneClient() {
        const { OAuthClient } = await import('../ottaorm-models/OAuthClient');
        const h = makeServer();
        const { client, tokens } = await connect(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        const row = (await OAuthClient.findForApp('app', client.client_id))!;
        await row.destroy();
        expect(await OAuthClient.findForApp('app', client.client_id)).toBeNull();
        return { h, client, tokens, kept };
    }

    it('refuses a pending code once the client row is gone', async () => {
        const { h, kept } = await goneClient();
        const replay = await exchange(h, kept);
        expect(replay.response.status).toBe(400);
        expect(replay.body.error).toMatch(/^invalid_(client|grant)$/);
    });

    it('refuses a refresh once the client row is gone', async () => {
        const { h, client, tokens } = await goneClient();
        const after = await refresh(h, { client_id: client.client_id, refresh_token: tokens.refresh_token });
        expect(after.response.status).toBe(400);
        expect(after.body.error).toMatch(/^invalid_(client|grant)$/);
    });
});

describe('revokeAllForUser (a new password)', () => {
    it("ends one person's tokens and codes for every app, says so once per app, and leaves everyone else", async () => {
        const h = makeServer();
        const first = await connect(h);
        const second = await connect(h);
        const kept = await pendingCode(h, first.client.client_id, first.client.redirect_uris[0]);
        h.state.session = { userId: 'u-2', organizations: [{ id: 'org-1', name: 'Acme' }] };
        const theirs = await pendingCode(h, first.client.client_id, first.client.redirect_uris[0]);
        h.events.length = 0;

        expect(await h.server.revokeAllForUser(ENV, 'u-1', 'password-reset')).toBe(2);
        expect(h.events.map((event) => event.type === 'token.revoked' && [event.clientId, event.via]).sort()).toEqual(
            [first, second].map(({ client }) => [client.client_id, 'password-reset']).sort(),
        );
        for (const { tokens } of [first, second]) expect(await h.server.verify(ENV, tokens.access_token)).toBeNull();
        expect((await exchange(h, kept)).body.error).toBe('invalid_grant');
        expect((await exchange(h, theirs)).response.status).toBe(200);
        expect(await h.server.revokeAllForUser(ENV, '', 'password-reset')).toBe(0);
        expect(await liveFor('u-2', first.client.client_id, h.clock.now)).toHaveLength(1);
    });

    it('withdraws quietly: a code taken back mid-exchange is not recorded as a stolen one', async () => {
        const h = makeServer();
        const { client } = await connect(h);
        const kept = await pendingCode(h, client.client_id, client.redirect_uris[0]);
        const markUsed = OAuthCode.markUsed.bind(OAuthCode);
        vi.spyOn(OAuthCode, 'markUsed').mockImplementationOnce(async (...args) => {
            await h.server.revokeAllForUser(ENV, 'u-1', 'password-change');
            return markUsed(...args);
        });
        expect((await exchange(h, kept)).body.error).toBe('invalid_grant');
        expect(h.events.some((event) => event.type === 'code.reuse')).toBe(false);
    });
});

describe('tokens after a disconnect (controls)', () => {
    it('refuses the access token and a refresh with the disconnected refresh token', async () => {
        const h = makeServer();
        const { client, tokens } = await connect(h);
        h.clock.now += 60_000;
        const rotated = await refresh(h, { client_id: client.client_id, refresh_token: tokens.refresh_token });
        expect(rotated.response.status).toBe(200);
        expect((await disconnect(h, client.client_id)).status).toBe(200);
        expect(await h.server.verify(ENV, rotated.body.access_token)).toBeNull();
        const after = await refresh(h, { client_id: client.client_id, refresh_token: rotated.body.refresh_token });
        expect(after.response.status).toBe(400);
        expect(after.body.error).toBe('invalid_grant');
        expect(await connections(h)).toEqual([]);
    });
});
