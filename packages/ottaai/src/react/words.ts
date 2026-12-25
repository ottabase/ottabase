// ============================================================
// @ottabase/ottaai/react: what the resolver and the providers say, in plain words
// ============================================================
// Every code keeps a sentence of its own. "Why am I not on my own key?" is a question with
// a dozen different answers, and a shared "something went wrong" answers none of them.
// ============================================================

import type { VerifyResult } from '../resolver/verify';
import type { CredentialVerdict, CredentialView } from '../types';

/** Why the person's own key is not the one in use (`tenantReason`), or why a resolution ended where it did. */
export function explainReason(reason: string): string {
    switch (reason) {
        case 'SELECTED':
            return 'It fits best of the keys you may use.';
        case 'NO_CREDENTIAL':
            return 'You have not connected a provider yet.';
        case 'ALL_DISABLED':
            return 'Your saved connection is paused. Resume it to use your own key.';
        case 'MODEL_PROVIDER_MISMATCH':
            return 'Your key is for a different provider than the model this feature uses.';
        case 'CAPABILITY_UNMET':
            return 'Your model cannot do what this feature needs. Pick a different model.';
        case 'PROVIDER_UNREGISTERED':
            return 'That provider is no longer available on this deployment.';
        case 'APP_MISMATCH':
            return 'Your key was connected in a different app and does not apply here.';
        case 'NOT_IN_SCOPE':
            return 'Your key was connected in a different workspace and does not apply here.';
        case 'CREDENTIAL_UNREADABLE':
            return 'Your saved key could not be read. Paste it again.';
        case 'SKIPPED_KEYLESS_MISMATCH':
            return 'Your connection has no API key, so it cannot be used with this provider.';
        case 'NO_TENANT_SECRET':
            return 'This feature needs your own API key. Add one to your connection.';
        case 'MERGE_INCOMPLETE':
            return 'Your connection is missing something the provider needs.';
        case 'IMPERSONATED_ACTOR':
            return 'Support sessions never spend your provider key.';
        case 'MODE_PLATFORM_ONLY':
            return 'This feature always runs on the included model.';
        case 'BYOK_DISABLED':
            return 'Own keys are switched off on this deployment.';
        case 'PLATFORM_INCOMPLETE':
            return 'There is no included model on this deployment, so a key of your own is needed.';
        default:
            return 'Running on the included model.';
    }
}

/** Why one saved key was, or was not, a candidate. */
export function explainVerdict(verdict: CredentialVerdict, selected: boolean): string {
    switch (verdict) {
        case 'ELIGIBLE':
            return selected ? 'Picked' : 'Would do, but another came first';
        case 'DISABLED':
            return 'Paused';
        case 'SOFT_DELETED':
            return 'Deleted';
        case 'APP_MISMATCH':
            return 'Belongs to another app';
        case 'NOT_IN_SCOPE':
            return 'Belongs to another workspace or person';
        case 'MODEL_PROVIDER_MISMATCH':
            return 'For a different provider than the model';
        case 'CAPABILITY_UNMET':
            return 'Its model cannot do this';
        case 'PROVIDER_UNREGISTERED':
            return 'Its provider is not available here';
        default:
            return verdict;
    }
}

/** What a failed call or test means, and what to do about it. Falls back to the server's own words. */
export function explainFailure(
    code: string | null | undefined,
    context: { provider: string; model?: string | null; message?: string },
): string {
    const { provider, model } = context;
    switch (code) {
        case 'INVALID_KEY':
            return `${provider} does not accept this key. Copy the whole key again, or make a new one there.`;
        case 'MODEL_NOT_FOUND':
            return model
                ? `${provider} has no model called ${model}, or this key may not use it. Check the name.`
                : `${provider} could not find the model. Name one that this key may use.`;
        case 'RATE_LIMITED':
            return `The key works, but ${provider} is turning calls away right now. Check your limit there, or try again shortly.`;
        case 'TIMEOUT':
            return `${provider} did not answer in time. Try again in a moment.`;
        case 'VERIFY_RATE_LIMITED':
            return 'That is a lot of tests in a row. Wait a few minutes before the next one.';
        case 'CREDENTIAL_UNREADABLE':
        case 'BAD_CIPHERTEXT':
        case 'DECRYPT_FAILED':
            return 'The stored key could not be read. Paste it again and save.';
        case 'FORBIDDEN':
            return 'You are not allowed to change this connection.';
        default:
            return context.message || `The call to ${provider} failed. Try again in a moment.`;
    }
}

/** A key that works but is being turned away is a warning, not a broken key. */
export const testTone = (result: Pick<VerifyResult, 'ok' | 'code'>): 'success' | 'warning' | 'destructive' =>
    result.ok ? 'success' : result.code === 'RATE_LIMITED' || result.code === 'TIMEOUT' ? 'warning' : 'destructive';

/** "••••abcd" as "key ending abcd". */
export function describeKey(row: Pick<CredentialView, 'keyHint'>): string {
    const end = row.keyHint?.replace(/^[•.*…\s]+/, '');
    return end ? `key ending ${end}` : row.keyHint ? 'key saved' : 'no key';
}
