import type { CSSProperties } from 'react';

export interface HelloBoxProps {
    /** Whom to greet. */
    name?: string;
    /** Classes for the box. */
    className?: string;
    /** Styles for the box. They win over its own. */
    style?: CSSProperties;
}

/**
 * The app's brand arrives as CSS variables, so a package takes its colours, corners and fonts from them and never names
 * a colour of its own. The value after the comma is for an app that has no brand engine.
 */
const box: CSSProperties = {
    display: 'inline-block',
    maxWidth: '100%',
    padding: '1rem 1.25rem',
    overflowWrap: 'anywhere',
    font: '600 1.125rem/1.4 var(--font-heading, ui-sans-serif, system-ui, sans-serif)',
    letterSpacing: '-0.02em',
    color: 'hsl(var(--card-foreground, 158 30% 7%))',
    backgroundColor: 'hsl(var(--card, 0 0% 100%))',
    border: '1px solid hsl(var(--border, 150 13% 87%))',
    borderRadius: 'var(--radius, 0.75rem)',
    boxShadow: 'var(--shadow-sm, 0 1px 2px rgb(12 22 18 / 0.05))',
};

/** A greeting in a box, in the colours of the app it is in. */
export function HelloBox({ name = 'World', className, style }: HelloBoxProps) {
    return (
        <div data-slot="hello-box" className={className} style={{ ...box, ...style }}>
            Hello, <span style={{ color: 'hsl(var(--primary, 157 82% 26%))' }}>{name}</span>
        </div>
    );
}

export default HelloBox;
