import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** 24px line icons, drawn at the size of their class. */
export function Icon({ children, className = 'size-4' }: { children: ReactNode; className?: string }) {
    return (
        <svg
            className={className}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
        >
            {children}
        </svg>
    );
}

const VARIANTS = {
    default:
        'h-[var(--control,2.25rem)] border border-primary bg-primary px-4 font-semibold text-primary-foreground hover:border-primary-hover hover:bg-primary-hover active:bg-primary-active',
    outline:
        'border border-border bg-card text-foreground shadow-xs hover:border-input hover:shadow-sm active:bg-muted',
    ghost: 'text-subtle-foreground hover:bg-muted hover:text-foreground',
};

/** The UI kit's button, without the kit: this package has no UI dependency. A brand reaches it by the same data-slot. */
export function UploadButton({
    variant = 'outline',
    className = 'h-[var(--control,2.25rem)] px-4',
    ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
    return (
        <button
            type="button"
            data-slot="button"
            data-variant={variant}
            className={`relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium leading-none transition duration-fast ease-theme disabled:pointer-events-none disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
            {...props}
        />
    );
}
