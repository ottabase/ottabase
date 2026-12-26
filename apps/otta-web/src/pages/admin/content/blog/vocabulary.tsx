/** What the tag, category and series pages share. */
import { Field, FieldDescription, FieldLabel, Input, SkeletonRows } from '@ottabase/ui';

/** The address of a tag, category or series: filled in from its name until someone writes their own. */
export function SlugField({
    id,
    value,
    onChange,
    prefix,
    suggestion,
    changes = false,
}: {
    id: string;
    value: string;
    onChange: (value: string) => void;
    prefix: string;
    suggestion: string;
    /** It is about to differ from the address people may already have. */
    changes?: boolean;
}) {
    return (
        <Field>
            <FieldLabel htmlFor={id}>Address</FieldLabel>
            <div className="flex h-(--control) items-center rounded-md border border-input bg-card pl-3 font-mono text-[0.8125rem] transition-shadow duration-fast focus-within:border-ring focus-within:shadow-[0_0_0_3px_hsl(var(--ring)/0.2)]">
                <span className="shrink-0 text-muted-foreground">{prefix}</span>
                <Input
                    id={id}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder={suggestion}
                    spellCheck={false}
                    className="h-full min-w-0 flex-1 border-0 bg-transparent px-0 font-mono text-[0.8125rem] shadow-none focus:border-transparent focus:shadow-none focus-visible:shadow-none"
                />
            </div>
            {changes && <FieldDescription>Links to the old address will stop working.</FieldDescription>}
        </Field>
    );
}

export function LoadingRows({ what, rows = 6 }: { what: string; rows?: number }) {
    return (
        <SkeletonRows
            label={`Loading ${what}`}
            rows={rows}
            lines={1}
            className="rounded-none border-x-0 [&>div]:h-14 [&>div]:px-0"
        />
    );
}
