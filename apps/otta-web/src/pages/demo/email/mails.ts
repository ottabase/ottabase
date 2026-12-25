/** Three mails an app sends, as the drafts the page starts from. */
export interface Draft {
    subject: string;
    header: string;
    body: string;
    footer: string;
    /** What fills the gaps. */
    values: Record<string, unknown>;
    /** The same as JSON while somebody types it there: it may be half-written. */
    json?: string;
}

export const MAILS: { id: string; label: string; time: string; draft: Draft }[] = [
    {
        id: 'login',
        label: 'Sign-in link',
        time: '09:41',
        draft: {
            subject: 'Your sign-in link for {{appName}}',
            header: 'Sign in to {{appName}}',
            body:
                '<p>Hi {{name}},</p>\n' +
                '<p>Open this on the device you want to sign in on.</p>\n' +
                '<p><a href="{{url}}">Sign in</a></p>',
            footer: '<p>It works once, until {{expiresAt}}. If you did not ask for it, leave it be.</p>',
            values: {
                appName: 'Fernhill Print',
                name: 'Marie Curie',
                url: 'https://fernhill.example/sign-in',
                expiresAt: '10:41 today',
            },
        },
    },
    {
        id: 'welcome',
        label: 'New account',
        time: '09:12',
        draft: {
            subject: 'Your account at {{appName}} is ready',
            header: 'Your orders have a home',
            body:
                '<p>Hi {{name}},</p>\n' +
                '<p>Proofs to approve, plates we keep for you and everything you ordered are in one place now.</p>\n' +
                '<p><a href="{{url}}">See your orders</a></p>',
            footer: '<p>A question? Reply to this mail and Johannes answers.</p>',
            values: { appName: 'Fernhill Print', name: 'Marie Curie', url: 'https://fernhill.example/orders' },
        },
    },
    {
        id: 'reset',
        label: 'Password reset',
        time: 'Mon',
        draft: {
            subject: 'Choose a new password for {{appName}}',
            header: 'Choose a new password',
            body:
                '<p>Somebody asked for a new password for {{email}}.</p>\n' +
                '<p><a href="{{url}}">Choose a password</a></p>',
            footer: '<p>If that was not you, nothing has changed and you can ignore this.</p>',
            values: {
                appName: 'Fernhill Print',
                email: 'marie@curie.example',
                url: 'https://fernhill.example/new-password',
            },
        },
    },
];
