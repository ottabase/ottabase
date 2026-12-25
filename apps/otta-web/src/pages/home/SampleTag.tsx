import { cn } from '@ottabase/ui';

/** Sits on the top edge of a piece that looks like a finished app, so nobody takes the example for the product. */
export function SampleTag({ className }: { className?: string }) {
    return (
        <span
            className={cn(
                'absolute left-4 top-0 z-10 -translate-y-1/2 whitespace-nowrap rounded-full border bg-card px-2.5 py-1 text-xs font-medium leading-none text-muted-foreground sm:left-6',
                className,
            )}
        >
            Sample implementation
        </span>
    );
}
