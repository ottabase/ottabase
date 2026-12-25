import { sanitizeJsonForScript, sanitizeSvgHtml, sanitizeUrl } from '@ottabase/utils/sanitize';
import { useMemo } from 'react';
import { useLinkRel } from '../inline';
import type { BlockRenderer } from '../types';

export interface CTAData {
    text?: string;
    url?: string;
    style?: 'primary' | 'secondary' | 'outline' | 'ghost';
    alignment?: 'left' | 'center' | 'right';
    openInNewTab?: boolean;
    icon?: string;
}

const alignmentClass: Record<NonNullable<CTAData['alignment']>, string> = {
    left: 'justify-start',
    center: 'justify-center',
    right: 'justify-end',
};

/** The kit's buttons, as links: same fills, same edges, same states. `variant` lets a theme's button CSS reach them. */
const BUTTONS: Record<NonNullable<CTAData['style']>, { variant: string; className: string }> = {
    primary: {
        variant: 'default',
        className:
            'border-primary bg-primary text-primary-foreground hover:border-primary-hover hover:bg-primary-hover active:bg-primary-active',
    },
    secondary: {
        variant: 'secondary',
        className: 'border-transparent bg-secondary text-secondary-foreground hover:bg-muted',
    },
    outline: {
        variant: 'outline',
        className: 'border-input bg-transparent text-primary hover:border-primary hover:bg-accent',
    },
    ghost: {
        variant: 'ghost',
        className: 'border-transparent bg-transparent text-foreground hover:bg-muted',
    },
};

const BASE =
    'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border px-6 py-2.5 text-center text-base font-semibold leading-tight no-underline transition duration-fast ease-theme [&_svg]:size-[1.125rem] [&_svg]:shrink-0';

/** The one thing to do next. */
const CTA: BlockRenderer<CTAData> = ({ data, className = '' }) => {
    const linkRel = useLinkRel();
    const buttonText = data?.text || 'Get started';
    const url = sanitizeUrl(data?.url);
    const alignment = data?.alignment || 'center';
    const openInNewTab = data?.openInNewTab ?? false;
    const icon = data?.icon;
    const justify = alignmentClass[alignment] ?? 'justify-center';
    const button = BUTTONS[data?.style || 'primary'] ?? BUTTONS.primary;

    const structuredData = useMemo(() => {
        if (!url || url === '#') return null;
        return {
            '@context': 'https://schema.org',
            '@type': 'Action',
            name: buttonText,
            target: {
                '@type': 'EntryPoint',
                urlTemplate: url,
            },
        };
    }, [buttonText, url]);

    return (
        <>
            {structuredData && (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: sanitizeJsonForScript(structuredData) }}
                />
            )}
            <div className={`${className} flex ${justify} otta-cta`} data-alignment={alignment}>
                <a
                    href={url}
                    target={openInNewTab ? '_blank' : '_self'}
                    rel={linkRel(Boolean(openInNewTab))}
                    className={`${BASE} ${button.className}`}
                    data-slot="button"
                    data-variant={button.variant}
                    itemScope
                    itemType="https://schema.org/Action"
                    itemProp="name"
                    aria-label={buttonText}
                >
                    {icon && <span dangerouslySetInnerHTML={{ __html: sanitizeSvgHtml(icon) }} aria-hidden="true" />}
                    {buttonText}
                </a>
            </div>
            <noscript>
                <div className={`flex ${justify}`}>
                    <a href={url} className={`${BASE} ${button.className}`}>
                        {buttonText}
                    </a>
                </div>
            </noscript>
        </>
    );
};

export default CTA;
