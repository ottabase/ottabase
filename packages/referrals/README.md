# @ottabase/referrals

Remembers who brought each new account. This package holds the table, the model and the rules for the names in the
links; the pages and the API around it are in the app.

[Referrals](../../docs/REFERRAL_SYSTEM.md) is the guide: how it works, the settings, the API, and how to reward
somebody.

## Install

```bash
pnpm otta add referrals my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/referrals.ts`, the line
in the package list and the page `/referrals`. Then [run the migrations](../kernel/README.md#install-packages-in-an-app)
to create its table. otta-web and the `saas` preset already have it. Then switch it on in the
[settings](../../docs/REFERRAL_SYSTEM.md#settings).

## Quick example

Whom did this person bring?

```typescript
import { ReferralTracking } from '@ottabase/referrals';

const rows = await ReferralTracking.forUser(userId, { status: 'completed', limit: 20 });
const { completed } = await ReferralTracking.getStats(userId);
console.log(completed, rows[0]?.get('conversionAt'));
```

A row also holds the id, the IP address and the browser of the new person. When you show rows to the one who brought
them, send `id`, `referralCode`, `status`, `createdAt` and `conversionAt`, and leave out the rest.

## Record a sign-up

otta-web does this when somebody registers, in `ottabase/helpers/referral-attribution.ts`. If you make accounts in
another way, write the row yourself:

```typescript
import { ReferralTracking } from '@ottabase/referrals';

await ReferralTracking.create({
    userId: referrerId,
    referralCode: 'ada',
    referredUserId: newUserId,
    status: 'completed',
    conversionAt: Date.now(),
});
```

Look the referrer up on the server, from the name. Do not take their id from the browser.

## Check or suggest a name

```typescript
import { generateReferralUsername, validateReferralUsername } from '@ottabase/referrals';

const { valid, error } = validateReferralUsername('ada_l');
if (!valid) return new Response(error, { status: 400 });

const free = await generateReferralUsername({ id: userId, name: 'Ada L' }, async (name) => isTaken(name));
console.log(free);
```

A name has 3 to 20 letters, digits or underscores.

## Reference

### Exports

| Export                                                                                      | What it is                                                     |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `createReferralsPackage(options)`                                                           | The manifest: the table, the model, and the routes you give it |
| `ReferralTracking`, `referralTrackingTable`                                                 | The model and its table                                        |
| `validateReferralUsername`, `generateReferralUsername`, `suggestReferralUsernames`          | For the names                                                  |
| `REFERRAL_USERNAME_MIN_LENGTH`, `REFERRAL_USERNAME_MAX_LENGTH`, `REFERRAL_USERNAME_PATTERN` | The rules, for a form                                          |

### Tables

`referral_tracking` has one row for each sign-up:

| Column                              | Holds                                                  |
| ----------------------------------- | ------------------------------------------------------ |
| `userId`, `referralCode`            | Who brought them, and the name that was in the link    |
| `referredUserId`                    | The new person                                         |
| `status`                            | `completed`. `pending` and `invalid` are there for you |
| `conversionAt`, `createdAt`         | When                                                   |
| `ipAddress`, `userAgent`, `referer` | Where they came from                                   |
| `meta`                              | JSON, such as the UTM tags                             |

`referralUsername` and `referredById` are columns of `users`.

## Limits

- Clicks are not in this table. They go to Cloudflare's analytics.
- `getStats` reads all rows of a person. Count in SQL for somebody with thousands.
