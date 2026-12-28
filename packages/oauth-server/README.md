# @ottabase/oauth-server

Lets people connect Claude, ChatGPT or Cursor to your app by saying yes on a page, without copying a key. It is the
OAuth 2.1 server behind the app's own [MCP endpoint](../mcp/README.md).

What a connected agent can do is the same as with a personal key: one person, in one organization, reading or also
writing. [Agent access](../../docs/AGENT_ACCESS.md) explains it for the maker of an app.

## Install

```bash
pnpm otta add oauth-server my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/oauth-server.ts` and
the line in the package list. Then [run the migrations](../kernel/README.md#install-packages-in-an-app) to create its
tables. otta-web and the `saas` preset already have it, with the consent page at `/oauth/authorize` and the **Connected
apps** card on the profile page.

It only works where the app and the Worker have one address. In development they are on two ports, so use a key there.

## Quick example

Give the address of the MCP server to Claude, ChatGPT or Cursor: `https://app.example.com/api/mcp`. The rest follows:

1. The client asks without a key. The 401 it gets says where to sign in.
2. It registers itself, and sends the person to the consent page.
3. The person signs in, picks an organization and agrees.
4. The client gets an access token for an hour, and a refresh token.

## Protect a route with a token

`mcp.ts` in otta-web does this for you. For a route of your own:

```typescript
import { apiKeys } from '../../ottabase/packages/apikeys';
import { oauthServer } from '../../ottabase/packages/oauth-server';
import { errorResponse } from '@ottabase/utils/http-errors';

const { origin } = new URL(request.url);
const verified = await oauthServer.verify(env, apiKeys.readToken(request) ?? '', origin);
if (!verified) {
    const refused = errorResponse('Connect again', 401);
    refused.headers.set('WWW-Authenticate', oauthServer.challenge(origin, 'invalid_token'));
    return refused;
}
console.log(verified.userId, verified.organizationId, verified.scopes);
```

A token says who it was given to, not that they are still a member. Check that before you act on it.
`oauthServer.isToken(token)` tells an access token from an API key.

## Build your own consent page

otta-web has one in `src/pages/oauth/OAuthConsentPage.tsx`. A page of your own does three things, in this order.

### Ask what to show

Call `GET /api/oauth/authorize/request` with the query string that the page was opened with.

| Answer                                       | What to do                                                                             |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| 200 with `client`, `scopes`, `organizations` | Show them, and let the person choose                                                   |
| 200 with `refused`                           | Show `refused.message`, and a button to `refused.returnTo`. Never go there by yourself |
| 401                                          | Send them to sign in, and back                                                         |
| 400 or 403                                   | Show the error                                                                         |

Always show `redirectHost`, the place they will be sent to. When `client.host` is there, that domain vouches for the
name; without it, anybody can have typed the name. Warn when `loopbackRedirect` is true, because any program on their
computer could be the one listening. A scope with `required` cannot be unticked.

### Send the decision

Send `POST /api/oauth/authorize` with the same values as JSON, and `organizationId`, `approve`, `csrf`, and
`grantedScopes` if they chose fewer. Everything is checked again.

### Go where the answer says

Follow `data.redirectTo`.

## Reference

### Entry points

| Import                          | Holds                                                                     |
| ------------------------------- | ------------------------------------------------------------------------- |
| `@ottabase/oauth-server`        | `createOAuthServer`, `createOAuthServerPackage`, the models and the types |
| `@ottabase/oauth-server/schema` | The tables                                                                |

### Options of `createOAuthServer`

`appId`, `resolveSession` and `verifyConsent` are required. The composition has all three. Consent asks `resolveSession`
twice, before and after the code is stored. The rest:

| Option                                         | Meaning                                                              | Default                    |
| ---------------------------------------------- | -------------------------------------------------------------------- | -------------------------- |
| `scopes`                                       | Each scope, with the sentence people read                            | `read` and `write`         |
| `defaultScopes`                                | Given when the client asks for none                                  | `['read']`                 |
| `requiredScopes`                               | In every grant                                                       | The default scopes         |
| `resourceName`                                 | The name of your app, for clients                                    | None                       |
| `resourcePath`                                 | What the tokens are for                                              | `/api/mcp`                 |
| `consentPath`                                  | Where the consent page is                                            | `/oauth/authorize`         |
| `basePath`                                     | Where the routes are. Keep it under `/api/`                          | `/api/oauth`               |
| `accessTokenTtl`, `refreshTokenTtl`, `codeTtl` | How long each lasts, in seconds                                      | An hour, 30 days, a minute |
| `accessTokenPrefix`, `refreshTokenPrefix`      | How each starts                                                      | `oat_`, `ort_`             |
| `clientMetadataDocuments`                      | Allow clients that are known by a web address, as Claude and ChatGPT | `true`                     |
| `dynamicRegistration`                          | Allow clients that register themselves, as Cursor                    | `true`                     |
| `rateLimit(env, key, request)`                 | A limit on `register`, `authorize`, `token` and `revoke`             | None                       |
| `onEvent(env, event)`                          | Told of every token given, refreshed, revoked or used twice          | None                       |

### Tables

`oauth_clients`, `oauth_codes` and `oauth_tokens`. Codes and tokens are kept as SHA-256 hashes. The generic API and the
CrudHub do not serve them.

### Routes

For clients. Open to every origin, and they never read a cookie:

| Route                                                         | Does                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| `GET /.well-known/oauth-authorization-server`                 | Describes the server (RFC 8414)                       |
| `GET /.well-known/oauth-protected-resource`, also `…/api/mcp` | Says which server guards the endpoint (RFC 9728)      |
| `POST /api/oauth/register`                                    | Registers a client (RFC 7591)                         |
| `POST /api/oauth/token`                                       | Gives or refreshes tokens. PKCE with S256 is required |
| `POST /api/oauth/revoke`                                      | Ends a connection (RFC 7009)                          |

For the signed-in person. A request with an `Authorization` header is refused, so an agent cannot act here:

| Route                                     | Does                                             |
| ----------------------------------------- | ------------------------------------------------ |
| `GET /api/oauth/authorize/request`        | What the consent page shows                      |
| `POST /api/oauth/authorize`               | The decision                                     |
| `GET /api/oauth/connections`              | Their connected apps                             |
| `DELETE /api/oauth/connections/:clientId` | Disconnects one: its tokens and its unused codes |

### Scheduled tasks

`oauth-server:prune`, daily at 03:23, deletes codes and tokens that ended more than a day ago.

### A new password

```typescript
await oauthServer.revokeAllForUser(env, userId, 'password-reset'); // or 'password-change'
```

Call it wherever your app sets a new password for someone. Whoever knew the old one may have connected an app. Every
token the person granted stops working, their unused codes no longer exchange, and `onEvent` hears of each app once. It
throws when the database does, so say so to the person instead of reporting success.

A consent under way at that moment gets no code if `resolveSession` already answers null for the old session. A sign-out
that takes time to reach every location is not enough for that: use `markAccessEnded` and `sessionPredatesAccessEnd` of
`@ottabase/auth/backend`.

## Limits

- Using a refresh token or a code twice ends the whole connection. Somebody may have a copy.
- A registered client whose row is deleted can no longer exchange a code or refresh a token. Access tokens it holds work
  until they end.
- While the app is in read-only mode, nobody can connect, refresh, revoke or disconnect. Tokens that exist work until
  they end.
- Every client is public. There are no client secrets, no OpenID Connect, no JWT access tokens, no device flow and no
  second request for more scopes.
- What protects `DELETE /connections/:clientId` from other sites is the app's CORS rules and its `SameSite=Lax` cookie.
  Keep both.
