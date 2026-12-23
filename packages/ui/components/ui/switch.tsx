'use client';

import * as React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';

import { cn } from '@ottabase/ui/lib/utils';

/* Design System v1 switch: a 34×20 track on the strong border colour, primary when on. */
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
    return (
        <SwitchPrimitive.Root
            data-slot="switch"
            className={cn(
                'group/switch peer inline-flex h-5 w-[34px] shrink-0 items-center rounded-full border-0 p-0.5 transition duration-normal ease-theme disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-[color:var(--control-edge)]',
                className,
            )}
            {...props}
        >
            <SwitchPrimitive.Thumb
                data-slot="switch-thumb"
                // Pressing it squeezes the thumb towards where it is about to go
                className="pointer-events-none block h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.25)] transition-[translate,width] duration-normal ease-[var(--ease-spring)] group-active/switch:w-5 data-[state=checked]:translate-x-[14px] data-[state=unchecked]:translate-x-0 group-active/switch:data-[state=checked]:translate-x-[10px]"
            />
        </SwitchPrimitive.Root>
    );
}

export { Switch };
