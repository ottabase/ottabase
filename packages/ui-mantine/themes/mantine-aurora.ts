import type { MantineThemeOverride } from '@mantine/core';

/** Violet, with greys that lean towards it in the dark. */
export const mantineAurora: MantineThemeOverride = {
    primaryColor: 'violet',
    primaryShade: 7,
    fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"',
    headings: {
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontWeight: '600',
        sizes: {
            h1: { fontSize: '3rem', lineHeight: '1.2' },
            h2: { fontSize: '2.25rem', lineHeight: '1.3' },
            h3: { fontSize: '1.875rem', lineHeight: '1.4' },
            h4: { fontSize: '1.5rem', lineHeight: '1.5' },
            h5: { fontSize: '1.25rem', lineHeight: '1.5' },
            h6: { fontSize: '1.125rem', lineHeight: '1.5' },
        },
    },

    colors: {
        violet: [
            '#f8f7ff',
            '#f1efff',
            '#e9e6ff',
            '#d4ceff',
            '#b8acff',
            '#9b8aff',
            '#7c6bff',
            '#6b5dff',
            '#5a52d5',
            '#4c44b0',
        ],
        blue: [
            '#f0f9ff',
            '#e0f3ff',
            '#bae6ff',
            '#7dd3fc',
            '#38bdf8',
            '#0ea5e9',
            '#0284c7',
            '#0369a1',
            '#075985',
            '#0c4a6e',
        ],
        green: [
            '#f0fdf4',
            '#dcfce7',
            '#bbf7d0',
            '#86efac',
            '#4ade80',
            '#22c55e',
            '#16a34a',
            '#15803d',
            '#166534',
            '#14532d',
        ],
        red: [
            '#fef2f2',
            '#fee2e2',
            '#fecaca',
            '#fca5a5',
            '#f87171',
            '#ef4444',
            '#dc2626',
            '#b91c1c',
            '#991b1b',
            '#7f1d1d',
        ],
        gray: [
            '#ffffff',
            '#f9fafb',
            '#f3f4f6',
            '#e5e7eb',
            '#d1d5db',
            '#9ca3af',
            '#6b7280',
            '#4b5563',
            '#374151',
            '#1f2937',
        ],
        // Text first, then hairlines, fills and the page: Mantine reads the dark theme from this scale by position
        dark: [
            '#e7e5f4',
            '#cfccdf',
            '#a5a1bd',
            '#77738f',
            '#48445f',
            '#39354d',
            '#28253a',
            '#1c1a2a',
            '#161422',
            '#100e19',
        ],
    },

    defaultRadius: 'md',
    radius: {
        xs: '4px',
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
        lg: '1.65',
        xl: '1.7',
    },

    shadows: {
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        sm: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
        md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
        lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
        xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
    },
};

export default mantineAurora;
