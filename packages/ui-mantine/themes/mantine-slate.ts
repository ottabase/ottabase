import type { MantineThemeOverride } from '@mantine/core';

/** Cool neutral greys, with ink for the main colour. */
export const mantineSlate: MantineThemeOverride = {
    primaryColor: 'slate',
    primaryShade: { light: 9, dark: 5 },
    fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"',
    headings: {
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        fontWeight: '600',
        sizes: {
            h1: { fontSize: '2.25rem', lineHeight: '1.2' },
            h2: { fontSize: '1.875rem', lineHeight: '1.3' },
            h3: { fontSize: '1.5rem', lineHeight: '1.4' },
            h4: { fontSize: '1.25rem', lineHeight: '1.5' },
            h5: { fontSize: '1.125rem', lineHeight: '1.5' },
            h6: { fontSize: '1rem', lineHeight: '1.5' },
        },
    },

    colors: {
        slate: [
            '#f8fafc',
            '#f1f5f9',
            '#e2e8f0',
            '#cbd5e1',
            '#94a3b8',
            '#64748b',
            '#475569',
            '#334155',
            '#1e293b',
            '#0f172a',
        ],
        // Text first, then hairlines, fills and the page: Mantine reads the dark theme from this scale by position
        dark: [
            '#e2e8f0',
            '#cbd5e1',
            '#94a3b8',
            '#64748b',
            '#3b4a61',
            '#2c394e',
            '#1c2739',
            '#131c2c',
            '#0f1726',
            '#0b111d',
        ],
        blue: [
            '#eff6ff',
            '#dbeafe',
            '#bfdbfe',
            '#93c5fd',
            '#60a5fa',
            '#3b82f6',
            '#2563eb',
            '#1d4ed8',
            '#1e40af',
            '#1e3a8a',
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
            '#fecaca',
            '#fca5a5',
            '#f87171',
            '#ef4444',
            '#dc2626',
            '#b91c1c',
            '#991b1b',
            '#7f1d1d',
            '#450a0a',
        ],
        yellow: [
            '#fefce8',
            '#fef3c7',
            '#fde68a',
            '#fcd34d',
            '#fbbf24',
            '#f59e0b',
            '#d97706',
            '#b45309',
            '#92400e',
            '#78350f',
        ],
    },

    defaultRadius: 'md',
    radius: {
        xs: '0.125rem', // 2px
        sm: '0.25rem', // 4px
        md: '0.375rem', // 6px
        lg: '0.5rem', // 8px
        xl: '0.75rem', // 12px
    },
    spacing: {
        xs: '0.5rem', // 8px
        sm: '0.75rem', // 12px
        md: '1rem', // 16px
        lg: '1.5rem', // 24px
        xl: '2rem', // 32px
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

export default mantineSlate;
