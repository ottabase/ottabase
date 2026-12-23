// ---------------------------------------------------------------------------
// Brand Engine – a kit's brand, in the shape a mail takes it (`setEmailBrand` in @ottabase/email)
// ---------------------------------------------------------------------------

import { hslToHex, parseHslChannels } from '../colors';
import type { ResolvedBrandConfig } from '../persistence/types';

export interface BrandForEmail {
    brandName: string;
    /** Only the email logo: the others may be SVG, which mail apps do not draw. */
    logoUrl?: string;
    primaryColorHex?: string;
}

/** The name, the email logo and the primary colour of a kit. Mails have no variables, so the colour is a hex. */
export function brandForEmail(config: Pick<ResolvedBrandConfig, 'brandName' | 'logos' | 'theme'>): BrandForEmail {
    const primary = parseHslChannels(config.theme?.colors?.primary ?? '');
    return {
        brandName: config.brandName,
        ...(config.logos?.emailLogo ? { logoUrl: config.logos.emailLogo } : {}),
        ...(primary ? { primaryColorHex: hslToHex(primary.h, primary.s, primary.l) } : {}),
    };
}
