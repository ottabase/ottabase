import { Alert, AlertDescription, AlertTitle } from '@ottabase/ui';
import { useEffect, useRef } from 'react';

/**
 * Why a sheet's form was refused, as the last thing above its foot. A long form can be scrolled anywhere when that
 * happens, so the reason brings itself into view, clear of the foot that lies over the end of it.
 */
export function SheetError({ title, reason }: { title: string; reason: string }) {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        // In braces: newer browsers answer with a promise, which React would take for the effect's clean-up
        box.current?.scrollIntoView?.({ block: 'nearest' });
    }, [reason]);
    return (
        <div ref={box} className="scroll-mb-24">
            <Alert variant="destructive">
                <AlertTitle>{title}</AlertTitle>
                <AlertDescription>{reason}</AlertDescription>
            </Alert>
        </div>
    );
}
