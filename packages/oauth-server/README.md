# @ottabase/oauth-server

An OAuth 2.1 authorization server for an Ottabase app's own MCP endpoint, so Claude, ChatGPT and Cursor can connect as a
signed-in person after that person says yes on the app's consent page.

A token resolves exactly like a personal API key: one user, one organization, one app, scopes (`read`, `write`). The MCP
route checks it the same way and builds the same security context, so an agent connected over OAuth can do no more than
that person could with a key.

## What it does

- Discovery: RFC 8414 authorization server metadata and RFC 9728 protected resource metadata. Neither touches the
  database.
- Clients: Client ID Metadata Documents (the `client_id` is an https URL serving the client's metadata; Claude, ChatGPT
  and Claude Code use them) and RFC 7591 registration (Cursor, and MCP SDK clients without a metadata URL). Both give
  public clients: no client secret ever, PKCE instead.
- Consent: the app owns the page. It asks this package what to show, then posts the person's decision.
- Tokens: opaque, stored only as SHA-256 hashes, bound to one app and one resource, always expiring. A refresh rotates
  the pair; a refresh token used twice revokes everything issued from the same consent. A code used twice does the same,
  but only after the caller proves the code verifier: client id, redirect URI and PKCE are checked first, so a stranger
  replaying a stolen code cannot revoke the rightful holder's grant.

## Endpoints

| Method   | Path                                              | Who               | Does                                                             |
| -------- | ------------------------------------------------- | ----------------- | ---------------------------------------------------------------- |
| `GET`    | `/.well-known/oauth-authorization-server`         | anyone, CORS open | RFC 8414 metadata                                                |
| `GET`    | `/.well-known/oauth-protected-resource`           | anyone, CORS open | RFC 9728 metadata                                                |
| `GET`    | `/.well-known/oauth-protected-resource/api/mcp`   | anyone, CORS open | The same, at the path-suffixed URL clients try first             |
| `POST`   | `/api/oauth/register`                             | anyone, CORS open | RFC 7591 registration (JSON), rate limited                       |
| `GET`    | `/api/oauth/authorize/request?<authorize params>` | session           | Validates the request; returns what the consent page shows       |
| `POST`   | `/api/oauth/authorize`                            | session + CSRF    | The decision; returns where to send the browser                  |
| `POST`   | `/api/oauth/token`                                | client, CORS open | `authorization_code` (PKCE S256) and `refresh_token` (form)      |
| `POST`   | `/api/oauth/revoke`                               | client, CORS open | RFC 7009; revokes the whole grant the token belongs to           |
| `GET`    | `/api/oauth/connections`                          | session           | The person's connected apps                                      |
| `DELETE` | `/api/oauth/connections/:clientId`                | session           | Disconnects one app: its tokens and unused codes for this person |

The session endpoints refuse any request that carries an `Authorization` header, so no API key or access token ever acts
on them, and they are never CORS open. The wire endpoints never read a cookie.

Wire errors follow RFC 6749 5.2 (`{ error, error_description }`, `Cache-Control: no-store`). Session endpoint errors use
the app's usual `errorResponse` body (`{ error, code }`), and successes are wrapped in `{ data }`.

## Install

```typescript
// apps/otta-web/ottabase/packages/oauth-server.ts
import { createOAuthServer, createOAuthServerPackage } from '@ottabase/oauth-server';

export const oauthServer = createOAuthServer<CloudflareEnv>({
    appId: (env) => getAppId(env),
    // The app's session: the user and their ACTIVE organization memberships. `system` is dropped here anyway.
    resolveSession: async (request, env) => sessionWithOrganizations(request, env),
    // The app's CSRF and Origin check for the decision post. Return a Response to refuse.
    verifyConsent: (request, env, body) => verifyCsrf(request, env, body.csrf),
    rateLimit: (env, key, request) => enforceRateLimit(request, env, `oauth:${key}`),
    resourceName: 'Acme',
});

export const oauthServerPackage = createOAuthServerPackage<CloudflareEnv>({ server: oauthServer });
```

List `oauthServerPackage` in `ottabase/packages.ts` and re-export `@ottabase/oauth-server/schema` where the app gathers
its schema. That installs the `oauth_clients`, `oauth_codes` and `oauth_tokens` tables, their models (no policies: they
are not reachable through generic CRUD or the admin hub), both mounts, and the `oauth-server:prune` cron handler.

### Options

| Option                                         | Default                | Notes                                                                                                           |
| ---------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `appId(env)`                                   | required               | Every row is stamped with it; tokens from another app fail                                                      |
| `resolveSession(request, env)`                 | required               | `{ userId, organizations: [{ id, name }] }` or null. Consent asks twice, before and after the code is stored    |
| `verifyConsent(request, env, body)`            | required               | CSRF and Origin check on the decision                                                                           |
| `rateLimit?(env, key, request)`                | none                   | `key` is `register`, `authorize`, `token` or `revoke`                                                           |
| `scopes`                                       | `read`, `write`        | Name to the sentence the consent page shows                                                                     |
| `defaultScopes`                                | `['read']`             | Granted when a client asks for no scope                                                                         |
| `requiredScopes`                               | `defaultScopes`        | In every grant whatever the client asked; consent shows them locked. Must be a subset of `scopes`               |
| `resourcePath`                                 | `/api/mcp`             | The protected resource every token is bound to                                                                  |
| `resourceName`                                 | none                   | `resource_name` in the protected resource metadata                                                              |
| `consentPath`                                  | `/oauth/authorize`     | The app's consent page: the metadata's `authorization_endpoint`                                                 |
| `basePath`                                     | `/api/oauth`           | Keep it under `/api/`                                                                                           |
| `accessTokenTtl`, `refreshTokenTtl`, `codeTtl` | 1 hour, 30 days, 60 s  | Seconds. Each refresh starts a new refresh period                                                               |
| `accessTokenPrefix`, `refreshTokenPrefix`      | `oat_`, `ort_`         | A route tells an access token from an API key by the prefix                                                     |
| `clientMetadataDocuments`                      | `true`                 | Accept https URL client ids                                                                                     |
| `dynamicRegistration`                          | `true`                 | Accept RFC 7591 registration                                                                                    |
| `fetch`                                        | global `fetch`         | For metadata documents                                                                                          |
| `now`, `random`                                | `Date.now`, Web Crypto | For tests                                                                                                       |
| `onEvent?(env, event)`                         | none                   | `token.issued`, `token.refreshed`, `token.refresh_reuse`, `code.reuse`, `token.revoked`. Never carries a secret |

## The consent page

`/oauth/authorize` in the app's SPA. The client sends the browser there with the authorization request in the query.

1. `GET /api/oauth/authorize/request?<the same query>`.
    - `200 { data }`: show it. `data.client.name` is what the client calls itself; for a metadata document client also
      show `data.client.host`, the domain that vouches for it. Show `data.redirectHost`, and warn when
      `data.loopbackRedirect` is true (any program on the person's machine can receive that redirect). List
      `data.scopes` (each `{ name, description, required }`; show a required scope locked on, it is in every grant) and
      let the person pick one of `data.organizations`.
    - `200 { data: { refused: { message, returnTo, returnHost } } }`: the request is bad but the client is real. Show
      `message` and a button back to `returnHost`; follow `returnTo` only when the person clicks it. Anyone can register
      a client, so leaving on load would make your app a redirector to any address.
    - `400`, `403` (`NO_ORGANIZATION`) or `401`: show the error, redirect nowhere. Send a `401` to sign in and back.
2. `POST /api/oauth/authorize` with JSON
   `{ ...the query params, organizationId, approve: true | false, grantedScopes?, csrf }`. `grantedScopes` narrows what
   was asked; it can never add to it, and the required scopes ride along whatever it says. Everything is validated
   again; nothing the page sends is trusted.
3. `200 { data: { redirectTo } }`: `window.location.assign(data.redirectTo)`. It carries `code`, `state` and `iss`, or
   `error`, `state` and `iss`.

## Protecting the MCP route

```typescript
const token = bearerOf(request);
if (oauthServer.isToken(token)) {
    const verified = await oauthServer.verify(env, token, url.origin);
    if (!verified) return unauthorized(oauthServer.challenge(url.origin, 'invalid_token'));
    // verified: { userId, organizationId, appId, scopes, clientId, tokenId, resource, expiresAt }
    // Build the security context from userId + organizationId exactly as for an API key; that re-checks membership.
}
// No credential at all: 401 with WWW-Authenticate: oauthServer.challenge(url.origin). That starts the client's sign-in.
```

## A new password

```typescript
await oauthServer.revokeAllForUser(env, userId, 'password-reset'); // or 'password-change'
```

Call it wherever your app sets a new password for someone. Whoever knew the old one may have connected an app, and that
app's access outlives the session it was connected from. Every token the person granted stops working, their unused
codes no longer exchange, and `onEvent` gets one `token.revoked` per app that held tokens. It throws when the database
does, so say so to the person instead of reporting success.

A consent under way at that moment gets no code, if `resolveSession` already answers null for the old session. A
sign-out that takes time to reach every location is not enough for that: record the moment in the database too, before
you revoke, and compare the session with it (`markAccessEnded` and `sessionPredatesAccessEnd` in
`@ottabase/auth/backend`).

A registered client whose row is deleted can no longer exchange a code or refresh a token (`invalid_client`). Access
tokens it already holds work until they expire (`accessTokenTtl`, an hour by default).

## Read-only mode

The app's read-only killswitch refuses every `POST`, `PUT`, `PATCH` and `DELETE` except `/api/mcp`, so while it is on no
client can register, no one can consent, and no token is issued or refreshed. Access tokens already issued keep working
until they expire (an hour at most), then clients have to reconnect once the switch is off. Revocation (`POST /revoke`)
and disconnecting (`DELETE /connections/:clientId`) wait as well.

`DELETE /connections/:clientId` has no consent hook of its own. What keeps another site from calling it is the browser:
a cross-origin `DELETE` needs a CORS preflight, which the app answers for its own origins only, and the session cookie
is `SameSite=Lax`. Keep both if you change the app's CORS or cookie settings.

## Out of scope

- Confidential clients, client secrets, `private_key_jwt`. Every client is public and proves itself with PKCE. ChatGPT's
  metadata document declares `private_key_jwt`; it is accepted and treated as public, since this server advertises only
  `none`.
- OpenID Connect (ID tokens, userinfo, `jwks_uri`), JWT access tokens, token introspection.
- Step-up authorization (`insufficient_scope` and a second consent). The 401 challenge asks for every scope and the
  person narrows on the consent page.
- Device flow, client credentials, token exchange.
- Pushing a revoked membership into existing tokens: the security context built from a token re-checks membership on
  every request instead.
