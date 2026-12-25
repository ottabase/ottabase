import type { MantineThemeOverride } from '@mantine/core';

/** Black, white and the greys between. No colour until something needs one. */
export const mantineGraphite: MantineThemeOverride = {
    primaryColor: 'gray',
    primaryShade: { light: 9, dark: 5 },
    fontFamily:
        'Geist Sans, Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    headings: {
        fontFamily:
            'Geist Sans, Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        fontWeight: '600',
        sizes: {
            h1: { fontSize: '3rem', lineHeight: '1.1' },
            h2: { fontSize: '2.25rem', lineHeight: '1.2' },
            h3: { fontSize: '1.875rem', lineHeight: '1.3' },
            h4: { fontSize: '1.5rem', lineHeight: '1.4' },
            h5: { fontSize: '1.25rem', lineHeight: '1.5' },
            h6: { fontSize: '1.125rem', lineHeight: '1.5' },
        },
    },

    colors: {
        // Text first, then hairlines, fills and the page: Mantine reads the dark theme from this scale by position
        dark: [
            '#f4f4f5',
            '#d4d4d8',
            '#a1a1aa',
            '#71717a',
            '#47474e',
            '#37373d',
            '#26262a',
            '#1b1b1e',
            '#161618',
            '#101012',
        ],
        gray: [
            '#fafafa',
            '#f4f4f5',
            '#e4e4e7',
            '#d4d4d8',
            '#a1a1aa',
            '#71717a',
            '#52525b',
            '#3f3f46',
            '#27272a',
            '#18181b',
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
        violet: [
            '#f5f3ff',
            '#ede9fe',
            '#ddd6fe',
            '#c4b5fd',
            '#a78bfa',
            '#8b5cf6',
            '#7c3aed',
            '#6d28d9',
            '#5b21b6',
            '#4c1d95',
        ],
        pink: [
            '#fdf2f8',
            '#fce7f3',
            '#fbcfe8',
            '#f9a8d4',
            '#f472b6',
            '#ec4899',
            '#db2777',
            '#be185d',
            '#9d174d',
            '#831843',
        ],
        cyan: [
            '#ecfeff',
            '#cffafe',
            '#a5f3fc',
            '#67e8f9',
            '#22d3ee',
            '#06b6d4',
            '#0891b2',
            '#0e7490',
            '#155e75',
            '#164e63',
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
        orange: [
            '#fff7ed',
            '#ffedd5',
            '#fed7aa',
            '#fdba74',
            '#fb923c',
            '#f97316',
            '#ea580c',
            '#c2410c',
            '#9a3412',
            '#7c2d12',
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

    defaultRadius: 8,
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

    shadows: {
        xs: '0 0 0 1px rgba(0, 0, 0, 0.05)',
        sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
        lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
        xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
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
        sm: '1.45',
        md: '1.55',
        lg: '1.6',
        xl: '1.65',
    },
};

export default mantineGraphite;
