# @ottabase/auth

This package signs people in to an Ottabase app and keeps their sessions: passwords, Google and other OAuth providers,
email links, passkeys and two-factor sign-in. Reach for it when a route needs to know who is asking, or when you build a
sign-in, sign-up or security page. It runs on Web Crypto alone, with no auth service and no third-party auth library.

The web app has all of it wired already. In another workspace package, add `"@ottabase/auth": "workspace:*"` to its
`package.json`, with `@ottabase/cf`, `@ottabase/db`, `@ottabase/ottaorm` and `jotai`.

| Import                      | What it holds                                                     |
| --------------------------- | ----------------------------------------------------------------- |
| `@ottabase/auth/backend`    | The route handler, sessions, password hashing. For the Worker     |
| `@ottabase/auth/client`     | Functions the browser calls: sign in, sign out, reset, passkeys   |
| `@ottabase/auth/react`      | `useSession`, `useSessionBootstrap`, `useFactors`                 |
| `@ottabase/auth/components` | Sign-in and sign-up forms. The only one that loads `@ottabase/ui` |
| `@ottabase/auth/config`     | Which sign-in methods are switched on, read from the environment  |
| `@ottabase/auth/session`    | Small helpers that read a session                                 |
| `@ottabase/auth/providers`  | OAuth presets and the email-link sender                           |

## Setup

You need a D1 database bound as `OBCF_D1`, a KV namespace bound as `OBCF_KV`, and two variables. Without `OBCF_KV`
nobody can stay signed in, because every session is checked against it.

```bash
AUTH_SECRET="$(openssl rand -base64 32)"  # signs sessions; keep it secret
AUTH_URL="https://app.example.com"        # where people open the app
```

Hand `/api/auth/*` to the package in the Worker:

```typescript
import { handleAuthRequest, type AuthEnv } from '@ottabase/auth/backend';

export default {
    async fetch(request: Request, env: AuthEnv) {
        const { pathname } = new URL(request.url);
        if (pathname.startsWith('/api/auth/')) return handleAuthRequest(request, env);
        return new Response('Not found', { status: 404 });
    },
};
```

If your app answers some of these paths itself, such as `/api/auth/register`, match those first.

## Protect a route

```typescript
import { getSession, type AuthEnv } from '@ottabase/auth/backend';
import { errorResponse } from '@ottabase/utils/http-errors';

export async function handleNotes(request: Request, env: AuthEnv) {
    const session = await getSession(request, env);
    if (!session) return errorResponse('Sign in first', 401, { code: 'UNAUTHORIZED' });

    return Response.json({ owner: session.user.id });
}
```

`session.user` has `id`, `email`, `name`, `image`, `emailVerified`, `organizationId`, `roles`, `permissions`, `timezone`
and `locale`. In the web app, pass `getAuthOptions(env)` as the third argument, so every route reads the session by the
same rules. To check what the person may do, see [`@ottabase/rbac`](../rbac/README.md).

`@ottabase/auth/session` has `isAuthenticated`, `requireAuth` (throws), `getUserId`, `getUserEmail` and
`hasVerifiedEmail`, for code that is handed a session.

## Build a sign-in page

`LoginForm` shows the methods you switch on and calls you back. The calls come from `@ottabase/auth/client`.

```tsx
import { sendMagicLink, signInWithCredentials, signInWithProvider } from '@ottabase/auth/client';
import { LoginForm } from '@ottabase/auth/components';
import type { LoginConfig } from '@ottabase/auth/config';
import { useState } from 'react';

export function SignIn({ config }: { config: LoginConfig }) {
    const [error, setError] = useState<string>();
    const [linkSent, setLinkSent] = useState(false);

    return (
        <LoginForm
            socialProviders={config.socialProviders}
            showCredentials={config.showCredentials}
            showMagicLink={config.showMagicLink}
            magicLinkSuccess={linkSent}
            onMagicLinkReset={() => setLinkSent(false)}
            error={error}
            onSocialLogin={(id) => signInWithProvider(id, { redirectTo: '/dashboard' })}
            onCredentialsLogin={async ({ email, password }) => {
                const result = await signInWithCredentials({ email, password });
                if (result.twoFactorRequired) window.location.assign('/login/two-factor');
                else if (result.success) window.location.assign('/dashboard');
                else setError(result.error);
            }}
            onMagicLinkSend={async (email) => {
                const result = await sendMagicLink(email, { redirectTo: '/dashboard' });
                if (result.success) setLinkSent(true);
                else setError(result.error);
            }}
        />
    );
}
```

`config` comes from `getLoginConfig(env)` in `@ottabase/auth/config`, which reads the environment. The web app serves it
at `GET /api/auth/config` and adds `passkeys`: whether the app's address can have them.

| Prop                                   | What it does                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `defaultTab`                           | Which form shows first when password and email link are both on              |
| `isLoading`, `isSuccess`, `error`      | The states of the submit button, and a refusal said beside the form          |
| `otherWays`                            | Your own one-press ways in, under the passkey and provider buttons           |
| `magicLinkSuccess`, `onMagicLinkReset` | Swap the form for "link sent", and back                                      |
| `sentPicture`                          | Your own drawing on the "link sent" screen, in place of the envelope         |
| `showPasskey`, `onPasskeyLogin`        | Puts "Sign in with a passkey" first                                          |
| `onForgotPassword`                     | Shows "Forgot password?" and hands you the address typed so far              |
| `showRememberMe`, `defaultRememberMe`  | The choice reaches `onCredentialsLogin` and `onPasskeyLogin` as `rememberMe` |
| `showSignUp`, `onSignUpClick`          | A link to the sign-up page                                                   |
| `botCheck`                             | A widget above the submit button, shared by both forms                       |
| `plain`                                | The form without its card and title, for a page with its own frame           |

Pass `showPasskey` once you know that `config.passkeys` and `isPasskeySupported()` are both true, so the card does not
shift.

### Pieces for pages of your own

| Component                                  | What it is                                                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `RegisterForm`                             | Sign-up. `fieldErrors` puts a refusal beside its field, `termsContent` replaces the terms text                 |
| `CredentialsForm`, `MagicLinkForm`         | The two halves of `LoginForm`                                                                                  |
| `SocialLoginButtons`, `SocialLoginDivider` | One button per provider                                                                                        |
| `PasswordField`                            | A password with a show button and a Caps Lock notice. `showStrength` adds a bar that fills                     |
| `EmailSent`                                | The screen after a link was sent, with "Send it again" after 60 seconds. `picture` is your own drawing over it |
| `SubmitButton`                             | A button whose `state` is `idle`, `busy` or `done`                                                             |

`checkPassword(password)` is the rule behind the strength bar: 8 characters, both cases, a number and a symbol. It
returns `{ accepted, missing, progress }`. Your sign-up route must enforce the same rule itself.

### Ask for a bot check

The calls behind public forms take `headers`. Read the widget's token once per submit, right before the call.

```tsx
import { requestPasswordReset } from '@ottabase/auth/client';
import { useTurnstile } from '@ottabase/ui/turnstile';

export function ForgotPassword({ email }: { email: string }) {
    const human = useTurnstile('password-reset');

    async function send() {
        await requestPasswordReset(email, { headers: await human.headers() });
    }

    return (
        <form action={send}>
            {human.widget}
            <button>Send reset link</button>
        </form>
    );
}
```

The package does not check the token. The web app does, for the forms below, after a rate limit per IP address.

| Form                                    | Action           | If Cloudflare does not answer           |
| --------------------------------------- | ---------------- | --------------------------------------- |
| `POST /api/auth/callback/credentials`   | `signin`         | Lets the person through                 |
| `POST /api/auth/signin/email`           | `signin`         | Refuses                                 |
| `POST /api/auth/register`               | `register`       | Refuses                                 |
| `POST /api/auth/password/reset/request` | `password-reset` | Refuses                                 |
| `POST /api/auth/verify-email/resend`    | `verify-resend`  | Refuses. Not asked of someone signed in |

The three that send mail do so once per address per minute. A repeat gets the same answer and no mail.

## Read the session in React

Mount `useSessionBootstrap()` once, near the root. It reads the session and shares it. Every other component calls
`useSession()`, which makes no request of its own.

```tsx
import { useSession, useSessionBootstrap } from '@ottabase/auth/react';

export function SessionBootstrap() {
    useSessionBootstrap();
    return null;
}

export function AccountLink() {
    const { user, isAuthenticated, isInitialized, sessionError, refreshSession, logout } = useSession();

    if (!isInitialized) return <span aria-busy="true">Loading your account</span>;
    if (sessionError) return <button onClick={refreshSession}>Try again</button>;
    if (!isAuthenticated) return <a href="/login">Sign in</a>;
    return <button onClick={logout}>Sign out {user?.name}</button>;
}
```

- `sessionError` means the session could not be read, for example offline. The person is not signed out: the last known
  session stays.
- After a request that changes the person, call `updateUser({ name })` to show it at once and `refreshSession()` to read
  it back. `updateUser` changes what the browser shows, not the server.
- `invalidateAuthSession()` clears the session in the browser. Call it when your API answers 401.
- In the web app, import `useSession` from `@/lib/auth`, which also keeps the app's own state in step.

The server does not put a session in the HTML, so the first paint may show an old or signed-out state. Wait for
`isInitialized` before you decide what to show.

## Sign-in methods

A method is on when its environment variables are set. There is no code to change.

### Password

`hashPassword` and `verifyPassword` use PBKDF2-SHA256 with 100,000 rounds. A stored hash looks like
`pbkdf2$iterations$salt$hash`.

```typescript
import { hashPassword, verifyPassword } from '@ottabase/auth/backend';

const passwordHash = await hashPassword(password);
const matches = await verifyPassword(password, passwordHash);
```

After ten wrong passwords for one email address in 15 minutes, the next try is refused with 429 `TOO_MANY_ATTEMPTS`,
whether or not the account exists. The wait ends 15 minutes after the guesses that caused it, and the right password
starts the count again. Somebody who keeps guessing can hold that address, but its owner can still use a passkey, an
email link or OAuth.

If your own route sets or checks a password, use the same counter:

- `clearPasswordAttempts(email)` after a password reset.
- `passwordAttemptRefused(who, scope)` before you check a password somewhere else. Pick a `scope` in your code, never
  from the request.

### Google, GitHub, Discord, Microsoft and Auth0

1. Create an OAuth app in the provider's console. For Google that is an OAuth client ID of type "Web application".
2. Add the redirect address, exactly: `https://app.example.com/api/auth/callback/google`. Use the provider's ID at the
   end, and the host of `AUTH_URL`.
3. Set the variables. The button appears on the sign-in page.

| Provider  | ID         | Variables                                                            |
| --------- | ---------- | -------------------------------------------------------------------- |
| Google    | `google`   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                           |
| GitHub    | `github`   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`                           |
| Discord   | `discord`  | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`                         |
| Microsoft | `azure-ad` | `AZURE_AD_CLIENT_ID`, `AZURE_AD_CLIENT_SECRET`, `AZURE_AD_TENANT_ID` |
| Auth0     | `auth0`    | `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_ISSUER`             |

An OAuth sign-in never takes over an existing account with the same email address. The person lands on the sign-in page
with a notice, and signs in the way they did before. One exception is yours to allow: `oauthClaimsUnclaimedUsers` lets
an OAuth sign-in claim a user your app created ahead of time, if that user has no password and no linked sign-in, and
the provider says the address is verified.

Sign-in asks for identity only, and the provider's tokens are not stored. To read somebody's Gmail or calendar, build a
separate "connect" step with its own scopes and consent.

### Email link

`sendMagicLink(email, { redirectTo })` mails a link that works once, for 15 minutes. A new link cancels the one before
it. Links are stored as hashes, and their address comes from `AUTH_URL`.

The mail goes out through whichever provider [`@ottabase/email`](../email/README.md) picks for transactional mail.
Without one, the route answers `MAGIC_LINK_UNAVAILABLE` and the form does not offer the method. To follow a mail policy
of your own, pass a `mailer` in the [options](#options).

### Passkeys

`signInWithPasskey()` signs a person in with their fingerprint, face or PIN. A passkey counts as two factors, so nothing
more is asked.

Browsers tie a passkey to a domain. You need `AUTH_URL` on a real domain over https, or on `localhost` in development.
`http://127.0.0.1:3003` does not work, `http://localhost:3003` does. `passkeysAvailable(env)` tells you which you have.

## Two-factor sign-in

Two-factor is on for a person when they have an authenticator app or at least one passkey. From then on a password, an
email link or an OAuth sign-in is only the first step.

1. The first step gives a cookie that lasts 10 minutes instead of a session. `signInWithCredentials` returns
   `twoFactorRequired: true`. OAuth and email links redirect to `/login/two-factor` (option `twoFactorPage`).
2. The page asks what can finish the sign-in, and finishes it.

```typescript
import { getTwoFactorChallenge, submitTwoFactor } from '@ottabase/auth/client';

const { pending, methods, error } = await getTwoFactorChallenge();
// methods: { totp, passkey, recoveryCode }. `error` means "could not ask", not "expired".

const result = await submitTwoFactor({ code: '123456' }); // or { recoveryCode }, or { passkey: true }
if (result.success) window.location.assign('/dashboard');
```

- **Codes** are the usual six digits every 30 seconds. A code works once, and the one before and after are accepted too.
- **Recovery codes** come in tens, when two-factor is first turned on. They are shown once, stored as hashes, and each
  works once.
- **Guesses** are limited to five per sign-in and thirty per account in an hour, then 429. Passkeys are never limited,
  so a person who ran out of codes can still use one.
- The secrets of authenticator apps are encrypted with `AUTH_FACTOR_KEY`, or `AUTH_SECRET` when it is not set. If that
  key changes, those people get `AUTHENTICATOR_UNREADABLE`, sign in with a recovery code or a passkey, and set the app
  up again.

### Build a security page

`useFactors()` reads the person's factors: `{ data, error, pending, reload }`. Call `reload()` after each change.

| Call                                           | What it does                                                      |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| `startTotpSetup()`                             | Returns `secret` and `uri`. Show `uri` as a QR code               |
| `confirmTotpSetup(code)`                       | Turns it on. Returns `recoveryCodes` if this was the first factor |
| `disableTotp()`                                | Removes the authenticator app                                     |
| `addPasskey(name)`                             | Adds this device, named for you if you give no name               |
| `renamePasskey(id, name)`, `removePasskey(id)` | Manage the list                                                   |
| `regenerateRecoveryCodes()`                    | A fresh ten. The old ones stop working                            |

None of these throws. A failure is `{ success: false, error, code }`, and no answer at all has the code `NETWORK_ERROR`.
When the person closes the browser's passkey window you get `cancelled: true`: show nothing.

Changing a factor needs a sign-in from the last 15 minutes, else the answer is 403 `REAUTH_REQUIRED`. Your own sensitive
routes can ask for the same with `requireRecentSignIn(request, env, options)`, which returns `null` or the response to
send. A session that was ended gets that answer from it too, and on a request that changes something it is not a session
at all (see "End sessions" below).

### Require it

Return a time from `secondFactorRequiredFrom`, and from then on a person without two-factor cannot work in that
organization.

```typescript
import type { CreateAuthConfigOptions } from '@ottabase/auth/backend';

const options: CreateAuthConfigOptions = {
    secondFactorRequiredFrom: async (_env, { organizationId }) => {
        const policy = await readPolicy(organizationId);
        return policy?.twoFactorFrom ?? null; // epoch milliseconds, or null
    },
};
```

- The session still works for `/api/auth/*` and `/api/users/me`, and carries `twoFactorSetupRequired: true`, so the app
  can show its setup page. Every other route sees no session.
- The answer is read when the session is refreshed. After a change, call `bumpProfileVersion(userId, env)` for one
  person or `bumpOrganizationVersion(organizationId, env)` for everyone in it.
- If the function throws, sign-in is refused, so make it dependable.
- It asks about the organization a session is active in. A route that acts on another organization, named in the URL or
  in a row, must ask about that one itself. The web app does so with `secondFactorHeldBack` in
  `worker/lib/auth-utils.ts`.

A package can bring the rule through its manifest (`auth.secondFactorRequiredFrom`), with no code in the app.

### Reset it for someone

`resetTwoFactor(userId, env, options)` removes every factor of a person who lost their device. It does not check who is
asking: that is your route's job, and `requireRecentSignIn` belongs there.

otta-web has that route, `POST /api/admin/users/:userId/two-factor/reset`, for a platform admin who signed in within the
last 15 minutes and sends the CSRF token. It also signs the person out everywhere: whoever holds the factor that was not
theirs, or the lost device, is signed in with it. Its button is "Clear two-factor" on the person's page under Admin,
Users. The person gets an email, and the audit trail keeps who did it. An admin's own two-factor is turned off on their
security page, not here. When the one platform admin is the person locked out, make a second account a platform owner at
`/__bootstrap__/promote-owner` and clear it from there.

## Sessions

A session is a signed cookie plus a record in KV. The cookie says who the person is. The record holds what can change:
their organization, roles, permissions, name and picture.

- A request costs one signature check and one batch of KV reads. D1 is read only when something changed.
- A session lasts 30 days (`AUTH_SESSION_MAX_AGE`). It is not extended by use.
- If KV cannot be read, there is no session.
- `authAt` is when the person last proved who they are, and `signInMethod` is how (`password`, `oauth:google`,
  `passkey`). Neither changes during the session.

### After you change a person in the database

Live sessions keep the old values until you say so.

```typescript
import { bumpProfileVersion } from '@ottabase/auth/backend';

await bumpProfileVersion(userId, env); // the next request reads D1 again
```

Do this after changing a name, a picture, a role or a membership. For a change to a whole organization,
`bumpOrganizationVersion(organizationId, env)` does it in one call.

### End sessions

| Call                                        | What it ends                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| `revokeSession(userId, jti, env)`           | One session. Sign-out does it for you                                                 |
| `revokeOtherUserSessions(userId, jti, env)` | Every session but this one                                                            |
| `revokeAllUserSessions(userId, env)`        | All of them, and sign-ins waiting for a second factor. Use it after a password change |
| `purgeUserSessions(userId, env)`            | All of them, and deletes the records. Use it when you erase an account                |

**An ended session changes nothing, at once and everywhere.** The sign-out lives in KV and takes about a minute to reach
every location. So each of the four calls above also writes a mark to D1 (a row in `verification_tokens`), which every
location sees at once, and `getSession` asks it for every request that changes something: any method but GET, HEAD and
OPTIONS. For that minute an ended session can still read. It cannot write: the request finds no session, as it will
everywhere a minute later.

- The cost is one D1 read for a request that changes something, of two rows at most: a person has one mark for
  everything, and one for each session they ended since. Reads stay on KV alone.
- When D1 cannot answer, that one request gets 503 and the person stays signed in.
- An app without `OBCF_D1` has no marks and works on KV alone, as before.

"Sign out my other sessions" (`revokeOtherUserSessions`) also ends a session its list has not heard of yet, and a
sign-in that had not finished on another device: the marker it writes names the one session it spares.

Three cases are still yours:

- **Wait for the body before your router runs:** `request = await requestBodyArrived(request, env)`, and hand that
  request on. A session is judged when a handler asks for it, and a handler reads the body afterwards. Without the wait,
  a request held open would write whenever its sender lets the body go, also after the session was ended. otta-web calls
  it in `handleApiRequest`. It gives the same request back when there is no session cookie or no body. A body past 8 MB
  (an upload) is not held back: it goes on as it comes, and if the session ended before its last byte, the body breaks
  off there and the route's read of it fails.

- A route that hands out lasting access (a passkey, an API key, a connected app) asks
  `sessionPredatesAccessEnd(request, env)` twice, before its write and after it: refuse on true, and undo the write if
  it has become true. The second look is for a session that is ended while the route works, and the first is for a route
  reached with GET. The factor routes, the second-factor challenge and the password sign-in do this themselves.
- When one step revokes more than sessions (API keys, connected apps), call `markAccessEnded(userId, env)` first, so
  that nothing is handed out between the steps.

otta-web does more on a new password. A reset also disconnects every connected app and revokes the person's own API
keys; a change disconnects the apps and keeps the keys. When a step fails, the route answers 500 `REVOCATION_FAILED` and
says what is still open. Passkeys and the authenticator app stay, else whoever reads the mailbox could get past
two-factor with a reset, and the owner gets an email that lists them. If the only factor is a stranger's, the owner
cannot sign in to remove it: a platform admin clears it for them (see "Reset it for someone").

### When KV refuses a write

Every sign-in, sign-up and sign-out takes one KV write, and so do profile edits, caches and queue records. Workers Free
allows 1,000 a day for the whole account, reset at 00:00 UTC.

- A sign-in that cannot be stored answers 503 `SIGN_IN_UNAVAILABLE` with a message for the sign-in page. OAuth and magic
  links go back there with `?notice=auth.sign-in-unavailable`. `completeSignIn` and `createSessionCookieForUser` throw
  `SignInUnavailableError`, for routes that call them.
- A sign-out still clears the cookie, answers `{ success: true, revoked: false }` and logs
  `auth_sign_out_revoke_failed`. That browser is signed out. A copy of the cookie, if somebody has one, may still read
  until the session expires. It changes nothing: the sign-out is marked in D1 as well.

To keep writes for sign-ins, bind `OBCF_RATE_LIMITER` (without it the limiter counts in KV), turn Turnstile on and
require a verified address. Use Workers Paid for an app people depend on: writes are billed there, not refused.

### Show a person their sessions

```typescript
import {
    listUserSessions,
    readSessionIdentity,
    renameUserSession,
    revokeUserSessionById,
} from '@ottabase/auth/backend';

const me = await readSessionIdentity(request, env); // from the cookie alone
if (me) {
    const sessions = await listUserSessions(me.userId, env, me.jti);
    await renameUserSession(me.userId, sessions[0].id, 'Work laptop', env);
    await revokeUserSessionById(me.userId, sessions[1].id, env);
}
```

Each one has `id`, `name`, `createdAt`, `expiresAt`, `device` ("Chrome on Windows"), a masked `ip`, `geo` and `current`.
The `id` is safe to put in a page and only works for its owner. A session opened in the last minute may be missing, and
the list stops at 200. There is no "last used" time.

### Say why a request has no session

`sessionRefusal(request)` tells what `getSession` found on that same request.

| Value              | Meaning                                            | Answer with                           |
| ------------------ | -------------------------------------------------- | ------------------------------------- |
| `revoked`          | Ended from another device, or by a password change | 401                                   |
| `two-factor-setup` | Two-factor is required and not set up yet          | 401, and send the person to the setup |
| `unavailable`      | The session is fine but could not be refreshed now | 503. A 401 would sign the person out  |
| `null`             | No session                                         | 401                                   |

It is `undefined` when `getSession` has not seen this request. `wasSessionRevoked(request, env)` then finds out, for two
KV reads.

## Finish an account when someone signs in

`onSignIn` runs on every sign-in, before the session is made. Use it to give a new person their workspace.

```typescript
import type { CreateAuthConfigOptions } from '@ottabase/auth/backend';

const options: CreateAuthConfigOptions = {
    onSignIn: async ({ userId, email }) => {
        await ensureWorkspace(userId, email); // a throw refuses the sign-in
    },
    onSession: ({ userId }) => noteActivity(userId), // every page load: keep it cheap
};
```

If it throws, nobody is signed in: the password form gets 500 `ACCOUNT_PROVISIONING_FAILED`, and OAuth and email links
go to the error page. Catch anything that is not essential. A throw in `onSession` is ignored.

The very first person to sign in becomes the platform owner, and gets an organization unless `MULTI_TENANT_ENABLED` is
`false`. `bootstrapFirstUser()` does this before `onSignIn`, and only one person can ever claim it.

New accounts also get a `timezone` and a `locale` from the request. Pass `supportedLanguages` so the locale is one you
have translated.

### Announce accounts to the rest of the app

Pass `emit` to put these on your event bus. A throw is logged and does not affect the sign-in.

| Event                 | Sent when                                                                    |
| --------------------- | ---------------------------------------------------------------------------- |
| `user.created`        | OAuth or an email link makes an account                                      |
| `user.verified`       | An address becomes verified                                                  |
| `user.factor.changed` | An authenticator app, a passkey or recovery codes are added, removed or used |

Each payload has `userId` and `at`. `user.created` adds `email`, `name`, `method` (`oauth` or `magic-link`) and
`organizationId`, `user.verified` adds `email`, and `user.factor.changed` adds `factor` and `change`.

`organizationId` is `null` because `onSignIn` has not run yet. The app sends the same events for accounts it makes
itself. The web app does the wiring in `getAuthOptions` in `worker/lib/auth-utils.ts`, with
[`@ottabase/events`](../events/README.md).

## Write a sign-up route

Sign-up belongs to the app, because it knows what an account needs. Check the CSRF token first and finish with
`completeSignIn`, which is what the package's own sign-ins do.

```typescript
import { completeSignIn, requireCsrf, type AuthEnv, type CreateAuthConfigOptions } from '@ottabase/auth/backend';
import { errorResponse } from '@ottabase/utils/http-errors';

export async function register(request: Request, env: AuthEnv, options: CreateAuthConfigOptions) {
    const body = (await request.json()) as { email: string; password: string; csrfToken?: string };

    const rejected = await requireCsrf(request, env, body.csrfToken);
    if (rejected) return rejected;

    const user = await createUser(body); // your code: validate, hash the password, insert

    const signedIn = await completeSignIn(user, env, request, options, { signInMethod: 'register' });
    if (!signedIn) return errorResponse('The account was made, but signing in failed', 500);

    return Response.json({ success: true, session: signedIn.session }, { headers: { 'Set-Cookie': signedIn.cookie } });
}
```

For a sign-in with no request body, such as single sign-on, make the cookie with
`createSessionCookieForUser({ id, email, authAt: Date.now(), signInMethod: 'sso:acme' }, env, request, options)`. When
you replace an existing session, pass its own `authAt` and `signInMethod` from `readSessionIdentity`.

The browser side of CSRF is automatic: the functions in `@ottabase/auth/client` fetch the token and send it.
`getCsrfToken()` is there for your own forms. A request whose `Origin` is neither the app nor `AUTH_URL` is refused
before the token is looked at. Locally that is usually `localhost` against `127.0.0.1`.

## Reference

### Client functions

All of them are in `@ottabase/auth/client`, return `{ success, error, code, fieldErrors }` and do not throw.

| Function                                                                            | Calls                                                                          |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `signInWithCredentials`, `signInWithProvider`, `sendMagicLink`, `signInWithPasskey` | This package                                                                   |
| `signOut({ redirectTo })`                                                           | This package                                                                   |
| `getSession()`                                                                      | This package. Returns a `state`: `authenticated`, `anonymous` or `unavailable` |
| `registerWithCredentials`                                                           | The app's sign-up route                                                        |
| `requestEmailVerification`, `verifyEmail`                                           | The app's email routes                                                         |
| `requestPasswordReset`, `resetPassword`, `changePassword`                           | The app's password routes                                                      |

### Routes

The package answers these under `/api/auth`:

| Route                                          | Method            | What it does                                    |
| ---------------------------------------------- | ----------------- | ----------------------------------------------- |
| `csrf`, `session`                              | `GET`             | The CSRF token, and the session or `null`       |
| `callback/credentials`                         | `POST`            | Password sign-in                                |
| `signin/:provider`, `callback/:provider`       | `GET`             | OAuth, there and back                           |
| `signin/email`, `callback/email`               | `POST`, `GET`     | Send an email link, and open it                 |
| `passkey/options`, `callback/passkey`          | `POST`            | Passkey sign-in                                 |
| `two-factor/challenge`                         | `GET`, `POST`     | What a waiting sign-in needs, and its answer    |
| `two-factor/passkey-options`                   | `POST`            | Finish it with a passkey                        |
| `factors`                                      | `GET`             | The person's factors                            |
| `factors/totp`, `factors/totp/confirm`         | `POST`, `DELETE`  | Set up, confirm or remove the authenticator app |
| `factors/recovery-codes`                       | `POST`            | New recovery codes                              |
| `factors/passkeys`, `factors/passkeys/options` | `POST`            | Add a passkey                                   |
| `factors/passkeys/:id`                         | `PATCH`, `DELETE` | Rename or remove one                            |
| `signout`                                      | `POST`            | End this session                                |

The web app adds `register`, `config`, `verify-email`, `verify-email/resend`, `password/reset/request`,
`password/reset/confirm` and `password/change` in `worker/routes/auth.ts`.

`callbackUrl` must be a path in your app, such as `/profile`. Anything else becomes `/`.

### Options

Pass these to `handleAuthRequest` and `getSession` as the third argument (`CreateAuthConfigOptions`).

| Option                                       | Default                | What it does                                                                                |
| -------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------- |
| `sessionMaxAge`                              | 30 days                | Session length in seconds. Also `AUTH_SESSION_MAX_AGE`                                      |
| `disableCredentials`                         | `false`                | No password sign-in. Also `AUTH_DISABLE_CREDENTIALS`                                        |
| `requireVerifiedEmail`                       | `false`                | Refuse a password sign-in until the address is verified. Also `AUTH_REQUIRE_EMAIL_VERIFIED` |
| `minPasswordLength`                          | 6                      | Shorter passwords are refused without a check at sign-in                                    |
| `authorize`                                  | The users table        | Check a password yourself. Return the user or `null`                                        |
| `errorPage`                                  | `/login`               | Where a failed OAuth or email-link sign-in goes                                             |
| `twoFactorPage`                              | `/login/two-factor`    | Where the second step is asked for                                                          |
| `appName`                                    | The host of `AUTH_URL` | The name in authenticator apps and passkey windows                                          |
| `oauthClaimsUnclaimedUsers`                  | `false`                | See [OAuth](#google-github-discord-microsoft-and-auth0)                                     |
| `supportedLanguages`                         | Any                    | The languages a new account may get                                                         |
| `mailer`                                     | From the environment   | How email links are sent                                                                    |
| `onSignIn`, `onSignOut`, `onSession`, `emit` | None                   | See [above](#finish-an-account-when-someone-signs-in)                                       |
| `secondFactorRequiredFrom`                   | None                   | See [Require it](#require-it)                                                               |

### Environment variables

| Variable                         | What it does                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `AUTH_SECRET`                    | Required. Signs sessions and tokens. At least 16 characters, better 32                               |
| `AUTH_URL`                       | The address people use. Default `http://127.0.0.1:3003`, so set it in production                     |
| `AUTH_FACTOR_KEY`                | Encrypts authenticator secrets. Default `AUTH_SECRET`                                                |
| `AUTH_SESSION_MAX_AGE`           | Session length in seconds. Default 30 days                                                           |
| `AUTH_COOKIE_NAME`               | Replaces the cookie name `ottabase.<APP_ID>.session-token`                                           |
| `AUTH_DISABLE_CREDENTIALS`       | `true` turns password sign-in off                                                                    |
| `AUTH_REQUIRE_EMAIL_VERIFIED`    | `true` asks for a verified address first                                                             |
| `AUTH_ALLOW_INSECURE_DEV_SECRET` | `true` allows a built-in secret, only where `ENVIRONMENT` is `development`, `dev`, `test` or `local` |
| `MULTI_TENANT_ENABLED`           | `false` gives the first owner no organization                                                        |
| `EMAIL_FROM` and a mail provider | Email links. See [`@ottabase/email`](../email/README.md)                                             |

The OAuth variables are [above](#google-github-discord-microsoft-and-auth0). The web app also reads
`CORS_ALLOWED_ORIGINS`: extra addresses, separated by commas, that may call the API with cookies.

Without `AUTH_SECRET` the package stops with an error, also when `ENVIRONMENT` is missing. In production the cookie is
`Secure` and its name starts with `__Host-`. That needs `ENVIRONMENT` set to something other than a development value.

### Error codes

| Code                                               | Status   | Meaning                                                          |
| -------------------------------------------------- | -------- | ---------------------------------------------------------------- |
| `INVALID_CREDENTIALS`                              | 401      | Wrong address or password                                        |
| `CREDENTIALS_DISABLED`                             | 403      | Password sign-in is off                                          |
| `EMAIL_UNVERIFIED`                                 | 401      | The address must be verified first                               |
| `TOO_MANY_ATTEMPTS`                                | 429      | Too many wrong passwords or codes                                |
| `CSRF_INVALID`, `UNTRUSTED_ORIGIN`                 | 403      | The form token is missing, or the request came from another site |
| `SECOND_FACTOR_REQUIRED`                           | 200      | The password is right, and the second step is next               |
| `SECOND_FACTOR_EXPIRED`, `SECOND_FACTOR_INVALID`   | 401      | The 10 minutes are over, or the code is wrong                    |
| `AUTHENTICATOR_UNREADABLE`                         | 409      | The encryption key changed                                       |
| `REAUTH_REQUIRED`                                  | 403      | Sign in again to change this                                     |
| `TWO_FACTOR_REQUIRED`                              | 409      | The last factor cannot go while a policy asks for one            |
| `PASSKEYS_UNAVAILABLE`                             | 400      | The app's address cannot have passkeys                           |
| `PASSKEY_REFUSED`                                  | 401, 400 | The passkey did not check out, or could not be added             |
| `PASSKEY_EXISTS`, `ALREADY_ENABLED`                | 409      | Already added                                                    |
| `NO_PENDING_SETUP`, `NOT_ENABLED`                  | 409      | Start the setup first, or turn two-factor on first               |
| `MAGIC_LINK_UNAVAILABLE`, `MAGIC_LINK_SEND_FAILED` | 500, 502 | No mail provider, or it refused the mail                         |
| `ACCOUNT_PROVISIONING_FAILED`                      | 500      | `onSignIn` threw                                                 |
| `SECURITY_CONTEXT_UNAVAILABLE`                     | 503      | The session could not be refreshed now. Try again                |

An OAuth or email-link sign-in that fails goes to `errorPage` with `?notice=` and one of `auth.oauth-signin`,
`auth.oauth-callback`, `auth.oauth-account-not-linked`, `auth.verification` or `auth.account-provisioning`.
