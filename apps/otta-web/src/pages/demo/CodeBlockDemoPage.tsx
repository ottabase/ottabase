import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from '@ottabase/ui';
import { useState } from 'react';
import { DemoPageHeader } from './DemoPageHeader';
import { Facts, Stage, StageControl } from './Stage';

const SAMPLES = {
    tsx: {
        label: 'TSX',
        filename: 'InviteButton.tsx',
        code: `import { Button, useToast } from '@ottabase/ui';
import { useState } from 'react';

export function InviteButton({ email }: { email: string }) {
    const [sent, setSent] = useState(false);
    const { toast } = useToast();

    async function invite() {
        // One request per person, whatever the button is pressed
        await api.invitations.create({ email }, { idempotencyKey: \`invite:\${email}\` });
        setSent(true);
        toast({ title: 'Invitation sent' });
    }

    return (
        <Button onClick={invite} disabled={sent}>
            {sent ? 'Sent' : 'Send the invitation'}
        </Button>
    );
}`,
    },
    sql: {
        label: 'SQL',
        filename: 'active-members.sql',
        code: `-- Who came back this week, by organization
SELECT o.name, COUNT(DISTINCT s.user_id) AS people
FROM organizations o
JOIN memberships m ON m.organization_id = o.id
JOIN sessions s ON s.user_id = m.user_id
WHERE s.last_seen_at > unixepoch('now', '-7 days')
GROUP BY o.id
HAVING people >= 3
ORDER BY people DESC
LIMIT 20;`,
    },
    css: {
        label: 'CSS',
        filename: 'line.css',
        code: `/* The rule under a row fills from the left */
.row::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    height: 2px;
    background: hsl(var(--primary));
    transform: scaleX(0);
    transform-origin: left;
    transition: transform var(--duration-slow) var(--ease);
}

.row:hover::after {
    transform: scaleX(1);
}`,
    },
    json: {
        label: 'JSON',
        filename: 'cloudflare-config.json',
        code: `{
    "name": "otta-web",
    "build": "pnpm build",
    "verifyPaths": ["/", "/api/health"],
    "previews": true,
    "resources": {
        "d1": ["OBCF_D1"],
        "kv": ["OBCF_KV"],
        "queues": [{ "binding": "OBCF_QUEUE", "maxRetries": 3 }]
    }
}`,
    },
    bash: {
        label: 'Shell',
        filename: '',
        code: `# From a clone to a running app
pnpm install
pnpm otta setup
pnpm dev`,
    },
} as const;

type Sample = keyof typeof SAMPLES;

const LONG_LINE = `[2026-12-24T09:14:02.118Z] POST /api/webhooks/deliver 202 in 38ms endpoint=ep_8fk2 attempt=1 signature=v1,k0c9a7Jx4Q2mT8uWbVdYfZ next=none
[2026-12-24T09:14:05.902Z] POST /api/webhooks/deliver 503 in 1204ms endpoint=ep_41xq attempt=1 signature=v1,p7Rs3LhN6eKcGtBvXaQy next=2026-12-24T09:15:05Z`;

/** Props as they would be written, defaults left out. */
function toCode(language: string, props: Record<string, string | boolean | undefined>) {
    const written = Object.entries(props)
        .filter(([, value]) => value)
        .map(([name, value]) => (value === true ? `    ${name}` : `    ${name}="${value}"`));
    return [`<CodeBlock`, '    code={source}', `    language="${language}"`, ...written, '/>'].join('\n');
}

export function CodeBlockDemoPage() {
    const [sample, setSample] = useState<Sample>('tsx');
    const [named, setNamed] = useState(true);
    const [numbers, setNumbers] = useState(true);
    const [folds, setFolds] = useState(false);
    const [marked, setMarked] = useState('9-10');
    const [wraps, setWraps] = useState(true);
    const { code, filename } = SAMPLES[sample];
    // Lines are marked by their number, so there have to be numbers
    const highlightLines = numbers && /\d/.test(marked) ? marked : undefined;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Code in a terminal of its own: coloured, numbered, folded when it is long, and one press from the clipboard." />

            <Stage
                title="Set it up"
                code={toCode(sample, {
                    filename: named ? filename : undefined,
                    showLineNumbers: numbers,
                    highlightLines,
                    collapsible: folds,
                })}
                controls={
                    <>
                        <StageControl label="Language" htmlFor="code-language">
                            <Select
                                value={sample}
                                onValueChange={(value) => {
                                    setSample(value as Sample);
                                    setMarked('');
                                }}
                            >
                                <SelectTrigger id="code-language" className="h-9 w-28">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {Object.entries(SAMPLES).map(([key, { label }]) => (
                                        <SelectItem key={key} value={key}>
                                            {label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </StageControl>
                        <StageControl label="File name" htmlFor="code-name">
                            <Switch
                                id="code-name"
                                checked={named && Boolean(filename)}
                                disabled={!filename}
                                onCheckedChange={setNamed}
                            />
                        </StageControl>
                        <StageControl label="Line numbers" htmlFor="code-numbers">
                            <Switch id="code-numbers" checked={numbers} onCheckedChange={setNumbers} />
                        </StageControl>
                        <StageControl label="Marked lines" htmlFor="code-marked">
                            <Input
                                id="code-marked"
                                value={marked}
                                disabled={!numbers}
                                placeholder="2, 5-7"
                                onChange={(event) => setMarked(event.target.value)}
                                className="h-9 w-24 font-mono"
                            />
                        </StageControl>
                        <StageControl label="Can fold" htmlFor="code-folds">
                            <Switch id="code-folds" checked={folds} onCheckedChange={setFolds} />
                        </StageControl>
                    </>
                }
            >
                <div className="w-full max-w-3xl">
                    <CodeBlock
                        key={sample}
                        code={code}
                        language={sample}
                        filename={(named && filename) || undefined}
                        showLineNumbers={numbers}
                        highlightLines={highlightLines}
                        collapsible={folds}
                        collapsibleThreshold={3}
                    />
                </div>
            </Stage>

            <Stage
                title="Lines that do not fit"
                description="A log is read, so its lines wrap. Code is copied, so its lines scroll."
                code={toCode('text', { wrapLongLines: wraps, hideHeader: true })}
                controls={
                    <StageControl label="Wrap long lines" htmlFor="code-wraps">
                        <Switch id="code-wraps" checked={wraps} onCheckedChange={setWraps} />
                    </StageControl>
                }
            >
                <div className="w-full max-w-3xl">
                    <CodeBlock code={LONG_LINE} language="text" wrapLongLines={wraps} hideHeader />
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'One palette',
                        text: 'A code block is dark in both themes, so its colours are chosen once and read the same everywhere.',
                    },
                    {
                        title: 'Fifteen or so languages',
                        text: 'TypeScript, JSX, CSS, SQL, JSON, Shell, Python, Markdown, TOML and their relatives. Anything else is shown plain.',
                    },
                    {
                        title: 'Your own colours',
                        text: (
                            <>
                                Set <code>--syntax-keyword</code>, <code>--syntax-string</code> and their siblings in
                                your theme.
                            </>
                        ),
                    },
                ]}
            />
        </div>
    );
}
