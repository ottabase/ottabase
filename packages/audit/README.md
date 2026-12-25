# @ottabase/audit

Writes who did what, to which thing, into the audit log. Use it in a package, or in an app of your own, that has to show
later who changed something.

In otta-web you rarely need it. The app records its own requests from one list; see [In otta-web](#in-otta-web).

## Install

```bash
pnpm --filter ./apps/my-app add "@ottabase/audit@workspace:*"
```

No app has it by default. The table, `audit_logs`, and the model `AuditLog` are part of
[`@ottabase/ottaorm`](../ottaorm/README.md) and are always there.

## Quick example

```typescript
import { logUpdate } from '@ottabase/audit';

await logUpdate(
    'invoice',
    '1042',
    { status: { from: 'draft', to: 'sent' } },
    { userId, organizationId, appId: 'my-app' },
);
```

The last argument says who and where. Take it from the session, never from the request's headers.

## In otta-web

Admin > Security > Audit log shows the table. Two files fill it:

- `worker/lib/audit-trail.ts` has a list, `AUDITED`, of the requests that leave a row. To record a new route, add a line
  with its address, an action and a name for the thing. Name in `keep` the fields that are safe to store.
- `recordAudit(env, request, entry)` in `worker/lib/audit-record.ts` writes one from code. It adds the app, the address
  and the browser, and a row that cannot be written never fails the request.

## Record a change

| Function                                               | Records                                              |
| ------------------------------------------------------ | ---------------------------------------------------- |
| `logCreate(type, id, data, context)`                   | A new thing, with all of `data`                      |
| `logUpdate(type, id, changes, context)`                | A change, as `{ field: { from, to } }`               |
| `logDelete(type, id, context)`                         | A deletion                                           |
| `logRead(type, id, context)`                           | That somebody looked at something sensitive          |
| `logAuth(action, userId, email, context, success)`     | `login`, `logout` or `signup`                        |
| `logRoleAssign(userId, roleId, roleName, by, context)` | A role given. `logRoleRemove` is the other way round |
| `logFailure(action, type, error, context, id)`         | Something that was tried and failed                  |
| `log(userId, action, metadata, email)`                 | Anything else, without an organization               |
| `logAudit(entry)`                                      | A row you fill in yourself                           |

`context` may hold `userId`, `userEmail`, `organizationId`, `appId`, `ipAddress`, `userAgent`, `url` and `method`.
`extractRequestContext(request, userId, email)` fills in the last four.

Keep secrets out of it:

```typescript
import { detectChanges, extractRequestContext, logUpdate, sanitizeData } from '@ottabase/audit';

const changes = detectChanges(sanitizeData(before), sanitizeData(after));
await logUpdate('customer', id, changes, { ...extractRequestContext(request, userId), organizationId });
```

`sanitizeData` replaces the values of `password`, `token`, `secret` and `apiKey`, or of the fields you name. It looks at
the top level only.

## Record a route

```typescript
import { withAudit } from '@ottabase/audit/middleware';
import { getSession } from '@ottabase/auth/backend';

export const createInvoice = withAudit(async (request: Request) => Response.json({ ok: true }), {
    resourceType: 'invoice',
    action: 'create',
    getActor: async (request) => {
        const session = await getSession(request, env);
        if (!session) return null;
        return { userId: session.user.id, organizationId: session.user.organizationId ?? undefined };
    },
});
```

Without `getActor` the row names nobody. Without `action` it comes from the method: `POST` is `create`, `DELETE` is
`delete`. `includeRequestBody` stores the whole body, so do not use it where one can hold a secret.

## Read the log

```typescript
import { AuditLog } from '@ottabase/ottaorm/models';

const rows = await AuditLog.where(
    { organizationId, resourceType: 'invoice' },
    { orderBy: 'createdAt', orderDirection: 'desc', limit: 100 },
);
```

Always ask for an organization. The model itself does not keep them apart.

otta-web deletes rows older than 90 days, in the scheduled task `audit:prune`. Change the number in its payload. In an
app of your own, call `AuditLog.pruneOlderThan(90, 'my-app')`.

## Reference

### Entry points

| Import                       | Holds                                         |
| ---------------------------- | --------------------------------------------- |
| `@ottabase/audit`            | Everything                                    |
| `@ottabase/audit/utils`      | The `log` functions and their helpers         |
| `@ottabase/audit/middleware` | `withAudit`, `createAuditMiddleware`, `Audit` |

### An entry

`action` and `resourceType` are required. The rest is `resourceId`, `userId`, `userEmail`, `organizationId`, `appId`,
`changes`, `metadata`, `ipAddress`, `userAgent`, `status` (`success`, `failure` or `error`) and `errorMessage`.

An action can be any word. The ones used so far are `create`, `read`, `update`, `delete`, `login`, `logout`, `signup`,
`password_change`, `password_reset`, `email_verify`, `role_assign`, `role_remove`, `permission_grant`,
`permission_revoke`, `export`, `import` and `custom`.

## Limits

- The `log` functions throw when the row cannot be written. Catch the error where the work matters more than the record.
  `withAudit` and `Audit` write the failure to the log and leave the request alone.
- Nothing stops code from changing or deleting rows. Only the generic API treats the table as read only.
