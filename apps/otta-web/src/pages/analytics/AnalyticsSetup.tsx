import { Button, SetupStep, SetupSteps } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { ExternalLink } from 'lucide-react';

const TOKEN = 'pnpm wrangler secret put CLOUDFLARE_ANALYTICS_API_TOKEN';
const ACCOUNT = `"vars": {
    "CLOUDFLARE_ACCOUNT_ID": "your account id"
}`;

/** Events are written without any setup; reading them back needs two values. What to set, and what will be here then. */
export function AnalyticsSetup({ onRetry, checking }: { onRetry: () => void; checking: boolean }) {
    return (
        <SetupSteps
            title="Two values, and the numbers appear here"
            description="The live site is already counting. This page cannot read the counts back until it may ask your Cloudflare account for them."
            onCheck={onRetry}
            checking={checking}
            note="Events from your own machine are not stored, so test on a deployed site."
        >
            <SetupStep title="Make a token that can only read analytics">
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    Create a custom token with one permission: Account, Account Analytics, Read.
                </p>
                <Button variant="outline" size="sm" className="self-start" asChild>
                    <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noreferrer">
                        <ExternalLink className="draw-line" />
                        Open API tokens in Cloudflare
                    </a>
                </Button>
            </SetupStep>
            <SetupStep title="Store the token as a secret">
                <CodeBlock code={TOKEN} language="bash" />
            </SetupStep>
            <SetupStep title="Name the account in wrangler.jsonc">
                <CodeBlock code={ACCOUNT} language="json" />
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    <code className="font-mono text-[0.8125rem]">otta deploy</code> fills this one in for you.
                </p>
            </SetupStep>
        </SetupSteps>
    );
}
