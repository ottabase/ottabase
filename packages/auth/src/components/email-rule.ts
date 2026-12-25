/** Why an address cannot be used, as the field says it, or undefined when it can. */
export function emailProblem(email: string): string | undefined {
    if (!email.trim()) return 'Enter your email address.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
        return 'That is not a full address. It looks like name@example.com.';
    return undefined;
}
