# Loading, errors and feedback

What a page shows while it waits, when something fails, and after someone acts. The pages under `src/pages/admin/access`
do all of it and are the ones to copy.

## While it loads

Show the shape of what is coming, not a spinner. `SkeletonRows` draws the rows of a list, `Skeleton` any other piece.
Give it words for a screen reader.

```tsx
import { SkeletonRows } from '@ottabase/ui';

if (isLoading) return <SkeletonRows label="Loading people" rows={8} />;
```

A spinner belongs inside the control that was pressed: `<Button loading={isPending}>`.

## When a request fails

`ApiErrorDisplay` says what went wrong and offers another try. Keep the `Error` itself rather than its message: the
component shows the details, the hint and the field errors that came with it.

```tsx
import { ApiErrorDisplay } from '@/components/ErrorBoundary';

const { data, error, refetch } = useApiQuery('/api/admin/users');

if (error) return <ApiErrorDisplay error={error} onRetry={() => refetch()} />;
```

The API client does not retry by itself. Queries try twice more, and only when the API says the failure may pass.

## When there is nothing

Say what will appear here and how to make the first one. Use `Empty` with the action that creates it in `EmptyContent`.

## After someone acts

A toast repeats the button's verb in the past tense: "Send invitation" gives "Invitation sent".

```tsx
import { toast } from '@ottabase/ui';

try {
    await invite.mutateAsync(values);
    toast.success('Invitation sent', { description: values.email });
} catch (error) {
    toast.error('The invitation was not sent', {
        description: error instanceof Error ? error.message : undefined,
    });
}
```

- An error about one field goes under that field, not in a toast.
- Say what did not happen and what to do next. Do not apologise.
- Anything that deletes asks first, in an `AlertDialog` whose way out says "Cancel".

## When a page breaks

`ErrorBoundary` catches an error thrown while rendering and shows "This page broke", with a way to try again. The app
has one around every page. Add your own around a part that may fail while the rest of the page stays useful.

```tsx
import { ErrorBoundary } from '@/components/ErrorBoundary';

<ErrorBoundary fallback={<p>The chart could not be drawn.</p>}>
    <Chart />
</ErrorBoundary>;
```

## Check these before you ship a page

| State      | How to see it                                                                 |
| ---------- | ----------------------------------------------------------------------------- |
| Loading    | Slow the network down in the browser's developer tools                        |
| Failed     | Stop the API (`wrangler dev`), then reload; press "Try again" with it back up |
| Not found  | Open the page with an ID that does not exist                                  |
| Refused    | Sign in as someone without the permission                                     |
| Empty      | Use a new organization                                                        |
| Long words | Give a record a very long name and look at it on a phone                      |
