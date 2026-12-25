import {
    Item,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemMedia,
    ItemTitle,
    LoadingOverlay,
    Skeleton,
    SkeletonRows,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { FileText } from 'lucide-react';
import { useState } from 'react';

const PROOFS = [
    ['Menus, second pass', 'Auguste has it since Monday'],
    ['Bookplates', 'Jane asked for a darker green'],
    ['Wedding invitations', 'Marie approved it this morning'],
];

export default function SkeletonExample() {
    const [state, setState] = useState<'first' | 'again' | 'here'>('first');
    return (
        <div className="flex w-full max-w-xl flex-col items-center gap-7">
            <ToggleGroup
                type="single"
                value={state}
                onValueChange={(value) => value && setState(value as typeof state)}
                aria-label="Where the list is"
            >
                <ToggleGroupItem value="first">The first time</ToggleGroupItem>
                <ToggleGroupItem value="again">Refreshing</ToggleGroupItem>
                <ToggleGroupItem value="here">Here</ToggleGroupItem>
            </ToggleGroup>
            <div className="min-h-[16.5rem] w-full">
                {state === 'first' ? (
                    <div className="flex flex-col gap-4">
                        <Skeleton className="h-5 w-32" />
                        <SkeletonRows label="Loading proofs" rows={3} />
                    </div>
                ) : (
                    <div className="flex flex-col gap-4">
                        <h4 className="text-base font-semibold leading-5 tracking-[-0.02em]">Proofs out</h4>
                        <div className="relative overflow-hidden rounded-xl border" aria-busy={state === 'again'}>
                            <ItemGroup className="divide-y">
                                {PROOFS.map(([name, line]) => (
                                    <Item key={name} size="sm" className="rounded-none border-0">
                                        <ItemMedia variant="icon">
                                            <FileText />
                                        </ItemMedia>
                                        <ItemContent>
                                            <ItemTitle>{name}</ItemTitle>
                                            <ItemDescription>{line}</ItemDescription>
                                        </ItemContent>
                                    </Item>
                                ))}
                            </ItemGroup>
                            <LoadingOverlay visible={state === 'again'} label="Checking for new ones" />
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
