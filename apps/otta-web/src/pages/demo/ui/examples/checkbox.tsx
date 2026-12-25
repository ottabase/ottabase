import { Checkbox, Label } from '@ottabase/ui';
import { useState } from 'react';

const PAPERS = ['Cotton, 600 gsm', 'Handmade, deckle edge', 'Board, 350 gsm'];

export default function CheckboxExample() {
    const [picked, setPicked] = useState<string[]>([PAPERS[0]]);
    const all = picked.length === PAPERS.length;
    return (
        <fieldset className="flex w-full max-w-xs flex-col rounded-xl border bg-card shadow-xs">
            <legend className="sr-only">Papers in the sample pack</legend>
            <div className="flex h-12 items-center gap-3 border-b px-4">
                <Checkbox
                    id="cb-all"
                    checked={all ? true : picked.length ? 'indeterminate' : false}
                    onCheckedChange={() => setPicked(all ? [] : PAPERS)}
                />
                <Label htmlFor="cb-all">Sample pack</Label>
                <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                    {picked.length} of {PAPERS.length}
                </span>
            </div>
            <div className="flex flex-col py-2">
                {PAPERS.map((paper, index) => (
                    <div key={paper} className="flex h-10 items-center gap-3 px-4">
                        <Checkbox
                            id={`cb-${index}`}
                            checked={picked.includes(paper)}
                            onCheckedChange={(on) =>
                                setPicked(on ? [...picked, paper] : picked.filter((other) => other !== paper))
                            }
                        />
                        <Label htmlFor={`cb-${index}`} className="font-medium">
                            {paper}
                        </Label>
                    </div>
                ))}
                <div className="flex h-10 items-center gap-3 px-4">
                    <Checkbox id="cb-out" disabled />
                    <Label htmlFor="cb-out" className="font-medium" hint="back in March">
                        Vellum
                    </Label>
                </div>
            </div>
        </fieldset>
    );
}
