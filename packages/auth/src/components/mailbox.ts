const MAILBOXES: Array<{ name: string; url: string; domains: string[] }> = [
    { name: 'Gmail', url: 'https://mail.google.com/mail/u/0/#inbox', domains: ['gmail.com', 'googlemail.com'] },
    {
        name: 'Outlook',
        url: 'https://outlook.live.com/mail/0/inbox',
        domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'],
    },
    { name: 'Yahoo Mail', url: 'https://mail.yahoo.com/', domains: ['yahoo.com', 'ymail.com'] },
    { name: 'iCloud Mail', url: 'https://www.icloud.com/mail', domains: ['icloud.com', 'me.com', 'mac.com'] },
    { name: 'Proton Mail', url: 'https://mail.proton.me/', domains: ['proton.me', 'protonmail.com', 'pm.me'] },
];

/** Where an address reads its mail on the web, when its domain says so. Null for a company's own domain. */
export function mailboxOf(email: string): { name: string; url: string } | null {
    const domain = email.trim().toLowerCase().split('@')[1] ?? '';
    const found = MAILBOXES.find((mailbox) => mailbox.domains.includes(domain));
    return found ? { name: found.name, url: found.url } : null;
}
