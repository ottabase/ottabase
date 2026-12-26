import { usePageTitle } from '@/components/SEOHead';
import { useSession } from '@/lib/auth';
import { Button } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { NOTICE_ALONE, PageNotice } from './PageNotice';

/**
 * Shown in place of a page the signed-in person may not open. It says who can, and which account they are using: the
 * usual reason is having signed in with the other one.
 */
export function NoAccessPage({
    title = 'This page is not open to you',
    who = 'the people it was opened to',
    inFrame = false,
}: {
    title?: string;
    /** Who it is for, inside "It is for …". */
    who?: string;
    /** It stands in the admin, with its rail beside it: it keeps to the sheet's left edge, and the way on is in there. */
    inFrame?: boolean;
}) {
    const { user } = useSession();
    usePageTitle(title);
    return (
        <PageNotice
            drawing="closed"
            title={title}
            text={
                <>
                    It is for {who}.{' '}
                    {user?.email && (
                        <>
                            You are signed in as{' '}
                            <span className="break-words font-medium text-foreground">{user.email}</span>.{' '}
                        </>
                    )}
                    Ask whoever runs this app to let you in, or sign in with another account.
                </>
            }
            className={inFrame ? undefined : NOTICE_ALONE}
        >
            <Button asChild>{inFrame ? <Link to="/admin">Admin overview</Link> : <Link to="/">Back home</Link>}</Button>
        </PageNotice>
    );
}
