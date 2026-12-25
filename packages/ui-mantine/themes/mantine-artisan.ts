import type { MantineThemeOverride } from '@mantine/core';

/** Burgundy and cream, with more air than the others. */
export const mantineArtisan: MantineThemeOverride = {
    primaryColor: 'burgundy',
    primaryShade: 6,
    fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"',
    headings: {
        fontFamily:
            '"Sohne", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        fontWeight: '700',
        sizes: {
            h1: { fontSize: '2.5rem', lineHeight: '1.15', fontWeight: '700' },
            h2: { fontSize: '2rem', lineHeight: '1.2', fontWeight: '700' },
            h3: { fontSize: '1.5rem', lineHeight: '1.3', fontWeight: '700' },
            h4: { fontSize: '1.25rem', lineHeight: '1.4', fontWeight: '600' },
            h5: { fontSize: '1.125rem', lineHeight: '1.5', fontWeight: '600' },
            h6: { fontSize: '1rem', lineHeight: '1.5', fontWeight: '600' },
        },
    },

    colors: {
        burgundy: [
            '#faf7f4',
            '#f0e6eb',
            '#e5cdd8',
            '#d4a8b9',
            '#c68da3',
            '#b8729a',
            '#a8577d',
            '#8b3a62',
            '#6d2d50',
            '#522040',
        ],
        // Text first, then hairlines, fills and the page: Mantine reads the dark theme from this scale by position
        dark: [
            '#f3e9ee',
            '#dccbd3',
            '#b39ca7',
            '#866f7a',
            '#553f4a',
            '#43313a',
            '#2f2129',
            '#21161c',
            '#1a1116',
            '#130c10',
        ],
        gold: [
            '#fffef5',
            '#fffbeb',
            '#fff8d6',
            '#fff5b2',
            '#fff28e',
            '#ffed5f',
            '#ffe833',
            '#e8d51b',
            '#d1c410',
            '#b3ad00',
        ],
        cream: [
            '#faf7f4',
            '#f5f0e9',
            '#f0e9e0',
            '#ebe2d7',
            '#e6dace',
            '#e1d2c5',
            '#dccabc',
            '#d7c2b3',
            '#d2baaa',
            '#cdb2a1',
        ],
        rose: [
            '#fdf0f3',
            '#f9d9e3',
            '#f1b3cc',
            '#e98bb8',
            '#e363a6',
            '#d73e91',
            '#c82c7d',
            '#b0206e',
            '#8a1759',
            '#6b0f48',
        ],
        blue: [
            '#e6f4fe',
            '#b3d9f2',
            '#80beec',
            '#4da3e6',
            '#2d8fd9',
            '#1a7bc7',
            '#1169b0',
            '#0d5a99',
            '#0a4a7f',
            '#063a66',
        ],
        green: [
            '#e6f7f0',
            '#b3e8d6',
            '#80d9ba',
            '#4dca9f',
            '#2db884',
            '#1aa670',
            '#119460',
            '#0d7d4f',
            '#096440',
            '#044b30',
        ],
        red: [
            '#fee8e5',
            '#f7b8ae',
            '#ed8876',
            '#e35844',
            '#d43c2b',
            '#bf2e1f',
            '#a62618',
            '#8c1f13',
            '#72180f',
            '#54100a',
        ],
        yellow: [
            '#fffae6',
            '#fff0b3',
            '#ffe680',
            '#ffdd4d',
            '#ffd41a',
            '#e6c200',
            '#ccaa00',
            '#b39500',
            '#998000',
            '#7a6200',
        ],
    },

    defaultRadius: 'md',
    radius: {
        xs: '0.25rem', // 4px
        sm: '0.375rem', // 6px
        md: '0.5rem', // 8px
        lg: '0.75rem', // 12px
        xl: '1rem', // 16px
    },
    spacing: {
        xs: '0.625rem', // 10px
        sm: '1rem', // 16px
        md: '1.5rem', // 24px
        lg: '2rem', // 32px
        xl: '2.5rem', // 40px
    },

    fontSizes: {
        xs: '0.75rem', // 12px
        sm: '0.875rem', // 14px
        md: '1rem', // 16px
        lg: '1.125rem', // 18px
        xl: '1.25rem', // 20px
    },

    lineHeights: {
        xs: '1.4',
        sm: '1.5',
        md: '1.6',
        lg: '1.7',
        xl: '1.8',
    },

    shadows: {
        xs: '0 1px 2px 0 rgb(168 87 125 / 0.04)',
        sm: '0 2px 4px 0 rgb(168 87 125 / 0.08), 0 1px 2px -1px rgb(168 87 125 / 0.04)',
        md: '0 4px 8px -2px rgb(168 87 125 / 0.12), 0 2px 4px -2px rgb(168 87 125 / 0.08)',
        lg: '0 8px 16px -4px rgb(168 87 125 / 0.15), 0 4px 8px -4px rgb(168 87 125 / 0.1)',
        xl: '0 20px 25px -5px rgb(168 87 125 / 0.2), 0 10px 15px -6px rgb(168 87 125 / 0.15)',
    },
};

export default mantineArtisan;
