import type { MantineThemeOverride } from '@mantine/core';

/** Clear blue on plain greys, in the system font: a dense screen of tables and forms. */
export const mantineAzure: MantineThemeOverride = {
    primaryColor: 'blue',
    primaryShade: 6,
    fontFamily:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
    headings: {
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        fontWeight: '600',
        sizes: {
            h1: { fontSize: '2.5rem', lineHeight: '1.23' },
            h2: { fontSize: '2rem', lineHeight: '1.35' },
            h3: { fontSize: '1.5rem', lineHeight: '1.35' },
            h4: { fontSize: '1.25rem', lineHeight: '1.4' },
            h5: { fontSize: '1rem', lineHeight: '1.5' },
            h6: { fontSize: '0.875rem', lineHeight: '1.6' },
        },
    },

    colors: {
        blue: [
            '#e6f7ff',
            '#bae7ff',
            '#91d5ff',
            '#69c0ff',
            '#40a9ff',
            '#1890ff',
            '#096dd9',
            '#0050b3',
            '#003a8c',
            '#002766',
        ],
        red: [
            '#fff2f0',
            '#ffece6',
            '#ffd8bf',
            '#ffbb96',
            '#ff9c6e',
            '#ff7a45',
            '#fa541c',
            '#d4380d',
            '#ad2102',
            '#871400',
        ],
        green: [
            '#f6ffed',
            '#d9f7be',
            '#b7eb8f',
            '#95de64',
            '#73d13d',
            '#52c41a',
            '#389e0d',
            '#237804',
            '#135200',
            '#092b00',
        ],
        yellow: [
            '#fffbe6',
            '#fff1b8',
            '#ffe58f',
            '#ffd666',
            '#ffc53d',
            '#faad14',
            '#d48806',
            '#ad6800',
            '#874d00',
            '#613400',
        ],
        gray: [
            '#ffffff',
            '#fafafa',
            '#f5f5f5',
            '#f0f0f0',
            '#d9d9d9',
            '#bfbfbf',
            '#8c8c8c',
            '#595959',
            '#434343',
            '#262626',
        ],
        // Text first, then hairlines, fills and the page: Mantine reads the dark theme from this scale by position
        dark: [
            '#e6e6e6',
            '#cfcfcf',
            '#a6a6a6',
            '#7a7a7a',
            '#4a4a4a',
            '#3a3a3a',
            '#2a2a2a',
            '#1f1f1f',
            '#181818',
            '#121212',
        ],
    },

    defaultRadius: 'sm',
    radius: {
        xs: '2px',
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '16px',
    },
    spacing: {
        xs: '8px',
        sm: '12px',
        md: '16px',
        lg: '24px',
        xl: '32px',
    },

    fontSizes: {
        xs: '12px',
        sm: '14px',
        md: '16px',
        lg: '18px',
        xl: '20px',
    },

    lineHeights: {
        xs: '1.5',
        sm: '1.5714',
        md: '1.5714',
        lg: '1.5556',
        xl: '1.5',
    },

    shadows: {
        xs: '0 1px 2px 0 rgba(0, 0, 0, 0.03), 0 1px 6px -1px rgba(0, 0, 0, 0.02), 0 2px 4px 0 rgba(0, 0, 0, 0.02)',
        sm: '0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09)',
        md: '0 4px 12px rgba(0, 0, 0, 0.15)',
        lg: '0 8px 24px rgba(0, 0, 0, 0.12)',
        xl: '0 12px 48px rgba(0, 0, 0, 0.18)',
    },
};

export default mantineAzure;
