import { Button, Separator, VisuallyHidden } from '@ottabase/ui';
import { Trash2 } from 'lucide-react';

export default function SeparatorExample() {
    return (
        <div className="flex w-full max-w-sm flex-col gap-4 text-sm">
            <span className="flex items-center justify-between font-medium">
                Fernhill Print
                <Button variant="ghost" size="icon-sm">
                    <Trash2 className="draw-line" />
                    {/* Read out, not drawn */}
                    <VisuallyHidden>Remove Fernhill Print</VisuallyHidden>
                </Button>
            </span>
            <Separator />
            <span className="flex h-5 items-center gap-4 text-muted-foreground">
                Orders
                <Separator orientation="vertical" />
                Proofs
                <Separator orientation="vertical" />
                Paper
            </span>
        </div>
    );
}
