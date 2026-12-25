import { CopyButton, EnvName } from '@ottabase/ui';

const LINK = 'https://fernhill.example/proofs/marie-curie';

export default function CopyButtonExample() {
    return (
        <div className="flex w-full max-w-lg flex-col gap-4">
            <div className="flex h-11 items-center gap-3 rounded-lg border bg-card pl-3 pr-1.5 shadow-xs">
                <EnvName>FERNHILL_KEY</EnvName>
                <code className="min-w-0 flex-1 truncate font-mono text-[0.8125rem] text-muted-foreground">
                    fh_live_7Qv2mR9sLx40
                </code>
                <CopyButton value="fh_live_7Qv2mR9sLx40" label="API key" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <CopyButton value={LINK} variant="outline">
                    Copy the proof link
                </CopyButton>
                <CopyButton value={LINK} label="proof link" notify variant="ghost" size="default">
                    Copy and say so
                </CopyButton>
            </div>
        </div>
    );
}
