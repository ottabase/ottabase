import {
    defaultVariantColorsResolver,
    rem,
    type CSSVariablesResolver,
    type MantineThemeOverride,
    type VariantColorsResolver,
} from '@mantine/core';

const token = (name: string, opacity?: number) =>
    opacity === undefined ? `hsl(var(--${name}))` : `hsl(var(--${name}) / ${opacity})`;

/** The controls that follow the brand by default: Mantine asks for their colours here, one variant at a time. */
const brandColors: VariantColorsResolver = (input) => {
    const color = input.color ?? input.theme.primaryColor;
    if (color !== input.theme.primaryColor) return defaultVariantColorsResolver(input);
    switch (input.variant) {
        case 'filled':
            return {
                background: token('primary'),
                hover: token('primary-hover'),
                color: token('primary-foreground'),
                border: '1px solid transparent',
            };
        case 'light':
            return {
                background: token('accent'),
                hover: token('accent-line'),
                color: token('accent-foreground'),
                border: `1px solid ${token('accent-line')}`,
            };
        case 'outline':
            return {
                background: 'transparent',
                hover: token('accent'),
                color: token('accent-foreground'),
                border: `1px solid ${token('accent-line')}`,
            };
        case 'subtle':
        case 'transparent':
            return {
                background: 'transparent',
                hover: input.variant === 'subtle' ? token('accent') : 'transparent',
                color: token('accent-foreground'),
                border: '1px solid transparent',
            };
        default:
            return defaultVariantColorsResolver(input);
    }
};

/**
 * Mantine drawn with the app's own tokens: the brand kit's colours, fonts and corners, in light and in dark. Change the
 * brand and the Mantine parts change with it, because every value below is a CSS variable the app already sets.
 */
export const mantineApp: MantineThemeOverride = {
    fontFamily: 'var(--font-body), ui-sans-serif, system-ui, sans-serif',
    fontFamilyMonospace: 'var(--font-mono), ui-monospace, monospace',
    headings: { fontFamily: 'var(--font-heading), ui-sans-serif, system-ui, sans-serif', fontWeight: '600' },
    defaultRadius: 'md',
    // The app's corners, one step apart, as its own parts have them
    radius: {
        xs: 'calc(var(--radius) - 6px)',
        sm: 'calc(var(--radius) - 4px)',
        md: 'calc(var(--radius) - 2px)',
        lg: 'var(--radius)',
        xl: 'calc(var(--radius) + 4px)',
    },
    shadows: {
        xs: 'var(--shadow-xs)',
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-xl)',
    },
    fontSizes: { xs: rem(12), sm: rem(14), md: rem(16), lg: rem(18), xl: rem(20) },
    variantColorResolver: brandColors,
    components: {
        Button: { styles: { label: { fontWeight: 500 } } },
        InputWrapper: { styles: { label: { fontWeight: 500, marginBottom: rem(8) } } },
        Input: {
            // Fields sit on the surface colour in the dark as well, not on a lighter fill
            vars: (_theme: unknown, props: { variant?: string }) => ({
                wrapper: (props.variant ?? 'default') === 'default' ? { '--input-bg': token('card') } : {},
            }),
        },
        Switch: { defaultProps: { withThumbIndicator: false } },
        Slider: {
            defaultProps: { thumbSize: 18 },
            styles: { thumb: { backgroundColor: token('card'), borderWidth: 2 } },
        },
    },
};

/** The same values for light and dark: the tokens themselves already know which of the two it is. */
const roles: Record<string, string> = {
    '--mantine-color-body': token('card'),
    '--mantine-color-text': token('foreground'),
    '--mantine-color-bright': token('foreground'),
    '--mantine-color-dimmed': token('muted-foreground'),
    '--mantine-color-placeholder': token('muted-foreground'),
    '--mantine-color-error': token('destructive-text'),
    '--mantine-color-anchor': token('accent-foreground'),
    '--mantine-color-default': token('card'),
    '--mantine-color-default-hover': token('muted'),
    '--mantine-color-default-color': token('foreground'),
    '--mantine-color-default-border': token('input'),
    '--mantine-color-disabled': token('muted'),
    '--mantine-color-disabled-color': token('faint-foreground'),
    '--mantine-color-disabled-border': token('border'),
    '--mantine-primary-color-filled': token('primary'),
    '--mantine-primary-color-filled-hover': token('primary-hover'),
    '--mantine-primary-color-light': token('accent'),
    '--mantine-primary-color-light-hover': token('accent-line'),
    '--mantine-primary-color-light-color': token('accent-foreground'),
    '--mantine-primary-color-contrast': token('primary-foreground'),
    // Tracks, hairlines and quiet fills are taken straight from these scales
    '--mantine-color-gray-0': token('muted'),
    '--mantine-color-gray-1': token('muted'),
    '--mantine-color-gray-2': token('secondary'),
    '--mantine-color-gray-3': token('border'),
    '--mantine-color-gray-4': token('input'),
    '--mantine-color-gray-5': token('faint-foreground'),
    '--mantine-color-gray-6': token('muted-foreground'),
    '--mantine-color-dark-3': token('faint-foreground'),
    '--mantine-color-dark-4': token('input'),
    '--mantine-color-dark-5': token('secondary'),
    '--mantine-color-dark-6': token('muted'),
    '--mantine-color-dark-7': token('card'),
    '--mantine-color-dark-8': token('muted'),
};

export const appVariables: CSSVariablesResolver = () => ({ variables: {}, light: roles, dark: roles });
