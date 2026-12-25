import { AppMark } from '@/components/AppMark';
import { useAppBrand } from '@/hooks/useAppBrand';
import { cn } from '@ottabase/ui';

/** The app, by name: the brand kit's logo, or its icon beside the name, or the app's own mark beside the name. */
export function BrandName({
    className,
    markClassName,
    nameClassName,
}: {
    className?: string;
    markClassName?: string;
    /** For the name beside the mark: where there is no room for all of it, hide it from sight, not from a screen reader. */
    nameClassName?: string;
}) {
    const { name, logo, icon } = useAppBrand();
    if (logo) {
        const image = 'h-6 w-auto max-w-44 object-contain object-left';
        return (
            <span className={cn('inline-flex min-w-0 shrink-0', className)}>
                <img src={logo.light} alt={name} className={cn(image, logo.dark && 'dark:hidden')} />
                {logo.dark && <img src={logo.dark} alt={name} className={cn(image, 'hidden dark:block')} />}
            </span>
        );
    }
    return (
        <span className={cn('inline-flex min-w-0 items-center gap-2.5', className)}>
            {icon ? (
                <img src={icon} alt="" className={cn('size-6 shrink-0 object-contain', markClassName)} />
            ) : (
                <AppMark name={name} className={cn('shrink-0', markClassName)} />
            )}
            <span
                className={cn(
                    'truncate font-heading text-[0.9375rem] font-semibold tracking-[-0.025em]',
                    nameClassName,
                )}
            >
                {name}
            </span>
        </span>
    );
}
