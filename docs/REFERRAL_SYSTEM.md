# Referrals

Every signed-in person gets a link to share, and the app remembers who brought each new account. Read this to switch
referrals on or off, to change how they work, or to build a reward on them.

It counts sign-ups. It does not pay or reward anyone: that part is yours to build.

## Try it

1. Sign in and open `/referrals`. The app gives you a name, such as `ada`, and a link with it.
2. In a private window, open `http://localhost:3003/?ref=ada`. The name disappears from the address.
3. Register there with an email address and a password. The form says who referred you.
4. Go back to `/referrals`. The sign-up is on the list.

The link itself is `http://localhost:3003/r/ada`. It opens the same page as in step 2.

## How it works

```text
/r/ada ──► /?ref=ada ──► the browser remembers "ada" for 90 days
                    └──► a click is counted

register ──► the account gets referredById, and a row is written
```

- **The first link wins.** While a name is remembered, a later link changes nothing.
- **The name leaves the address.** `?ref=ada` is removed after it is read, so people do not share it by accident.
- **Only the server decides.** At sign-up the browser sends the name, and the server looks the person up.
- **You cannot refer yourself.** Such a sign-up is not counted.

## Settings

In `apps/otta-web/ottabase/ottabase.config.ts`:

```typescript
features: {
    referrals: {
        enabled: true,
        trackClicks: true,
        expiryDays: 90,
        referralParam: 'ref',
    },
},
```

| Setting         | In the template | What it does                                          |
| --------------- | --------------- | ----------------------------------------------------- |
| `enabled`       | `true`          | Off: no name is remembered, and no sign-up is counted |
| `trackClicks`   | `true`          | Off: clicks are not counted. Sign-ups still are       |
| `expiryDays`    | `90`            | How long the browser remembers a name                 |
| `referralParam` | `'ref'`         | The word in the address. Letters, digits, `_` and `-` |

If you leave the block out, referrals are off and `expiryDays` is 30.

Change these in the file. The Worker also reads `REFERRALS_ENABLED`, `REFERRALS_TRACK_CLICKS`, `REFERRALS_EXPIRY_DAYS`
and `REFERRAL_PARAM` from its environment, but the browser cannot see those, and it does most of the work here.

Choose `referralParam` before you launch. Links with the old word stop counting when you change it. Links with `/r/`
keep working.

To remove referrals altogether, take `referralsPackage` out of `ottabase/packages.ts` and the `referrals` entry out of
`src/ottabase/config/packages.ts`.

## The name in the link

The first visit to `/referrals` picks one from the person's name or email address. They can change it there: 3 to 20
letters, digits or underscores, and not taken.

After a change, links with the old name stop working. Rows that exist stay.

`@ottabase/referrals` exports the check as `validateReferralUsername`.

## What is stored

| Where                      | What                                                                   |
| -------------------------- | ---------------------------------------------------------------------- |
| `referral_tracking`, in D1 | One row for each sign-up: who referred whom, when, IP address, browser |
| `users`                    | `referralUsername`, and `referredById` on the new account              |
| `OBCF_ANALYTICS_REFERRALS` | Clicks: name, country, browser, and the page the visitor came from     |
| The visitor's browser      | The name and the time, under `ottabase.referral`                       |

An IP address is personal data. Say in your privacy notice that you keep it, or stop writing it in
`ottabase/helpers/referral-attribution.ts`.

## The API

| Request                        | Who                     | What it does                                                 |
| ------------------------------ | ----------------------- | ------------------------------------------------------------ |
| `GET /r/:username`             | Anyone                  | Redirects to the home page with the name, and keeps UTM tags |
| `POST /api/referrals/track`    | Anyone                  | Counts a click. 404 for a name nobody has                    |
| `GET /api/referrals/user`      | The person              | Their name and totals                                        |
| `GET /api/referrals/stats`     | The person              | Totals only                                                  |
| `GET /api/referrals/tracking`  | The person              | Their sign-ups, in [pages](./API_PAGINATION.md)              |
| `PUT /api/referrals/username`  | The person              | Changes their name                                           |
| `GET /api/referrals/analytics` | Platform administrators | Clicks by country, name or day                               |

The person is always the one who is signed in. A `userId` in the address is ignored.

A sign-up in the list holds the name in the link, the state and the two dates. Who signed up, and from which address and
browser, is in the row and is never sent to the referrer.

Clicks show in the admin under **Growth**, **Analytics**, once
[analytics can be read](./CLOUDFLARE_CONFIGURATION_GUIDE.md#read-the-analytics).

## Reward a referral

Add your own step after `processReferralAttribution` in `apps/otta-web/worker/routes/auth.ts`. Its result says whether
the sign-up counted, and who referred it:

```typescript
if (attributionResult.attributed && attributionResult.referrerId) {
    await dispatch(env.OBCF_QUEUE, 'reward-referral', {
        referrerId: attributionResult.referrerId,
        newUserId,
    });
}
```

Reward something that costs the new person effort, such as a first payment. A sign-up alone is easy to fake.

## What it does not do

- **Sign-ups with Google, GitHub or a mailed link do not count.** Only the form with a password sends the name. To add
  them, call `processReferralAttribution` where such an account is made.
- **A wrong name can still take the place.** The browser forgets a name nobody has, but it learns that from the click
  route. With `trackClicks` off, or when that call fails, `?ref=nobody` stays until it expires.
- **Clicks are a hint, not a count.** `POST /api/referrals/track` is open to anyone and limited by IP address only.
- **There is one level.** Nobody earns from the referrals of the people they referred.

## When a sign-up is not counted

- The person registered in another browser, or with a provider
- The name was remembered more than `expiryDays` ago
- `enabled` is `false`
- The referrer changed their name after sharing the link

## Where it is

- `packages/referrals`: the table, the model and the rules for names
- `apps/otta-web/worker/routes/referrals.ts`: the API
- `apps/otta-web/src/components/ReferralTracker.tsx`: reads the address. The layout renders it, so do not add it again
- `apps/otta-web/src/components/ReferralDashboard.tsx`: the page
