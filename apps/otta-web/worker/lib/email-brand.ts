import { getOttabaseConfig } from '../../ottabase/config.loader';
import { brandForEmail } from '@ottabase/brand-engine';
import { resolveConfigFromFull, resolveFullBrandConfig } from '@ottabase/brand-engine/persistence';
import { setEmailBrand } from '@ottabase/email';
import { redactErrorForLog } from '@ottabase/utils/http-errors';
import { brandResolutionEnv } from './brand-html-inject';

/** The brand of the kit on the front page. Undefined without a database, or when no kit answers. */
async function frontPageBrand(env: CloudflareEnv, appId: string) {
    if (!env.OBCF_D1) return undefined;
    // Anyone can ask for a password mail, so it takes the cached brand but never writes one
    const full = await resolveFullBrandConfig(brandResolutionEnv(env), { appId, skipCacheWrite: true });
    const kit = full && resolveConfigFromFull(full, '/', 'light');
    return kit ? brandForEmail(kit) : undefined;
}

/**
 * Puts the app's brand on the mails that follow: the name, the email logo and the colour of the kit on its front page.
 * A mail matters more than its colour, so a brand that cannot be read leaves the app's own name.
 */
export async function applyEmailBrand(env: CloudflareEnv): Promise<void> {
    const { appId, appName } = getOttabaseConfig(env);
    try {
        const brand = await frontPageBrand(env, appId);
        setEmailBrand({ ...brand, brandName: brand?.brandName || appName });
    } catch (error) {
        console.error(JSON.stringify({ event: 'email_brand_unavailable', error: redactErrorForLog(error) }));
        setEmailBrand({ brandName: appName });
    }
}
