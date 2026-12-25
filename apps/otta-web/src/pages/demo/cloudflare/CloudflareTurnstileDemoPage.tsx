import { api, isApiError } from '@/lib/api';
import { TURNSTILE_TEST_KEYS } from '@ottabase/cf/turnstile';
import {
    Alert,
    AlertDescription,
    Button,
    cn,
    Field,
    FieldLabel,
    NativeSelect,
    NativeSelectOption,
    Spinner,
    StatusChip,
    Textarea,
} from '@ottabase/ui';
import { turnstileSiteKey, useTurnstile } from '@ottabase/ui/turnstile';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Stage, StageControl } from '../Stage';

type Mode = 'app' | 'pass' | 'block' | 'interactive';

/** Each mode's site key; the demo route pairs it with the matching secret. */
const MODES: Array<{ value: Mode; label: string; siteKey: string | null; hint: string }> = [
    {
        value: 'pass',
        label: 'Test key: always passes',
        siteKey: TURNSTILE_TEST_KEYS.site.pass,
        hint: 'A person. The check passes on its own.',
    },
    {
        value: 'interactive',
        label: 'Test key: asks for a click',
        siteKey: TURNSTILE_TEST_KEYS.site.interactive,
        hint: 'Somebody Cloudflare is unsure about. They have to press the box.',
    },
    {
        value: 'block',
        label: 'Test key: always blocked',
        siteKey: TURNSTILE_TEST_KEYS.site.block,
        hint: 'A bot. It gets no token that counts, so the form is refused.',
    },
];

/** What the server said about the token, as a form's route would decide. */
interface Verdict {
    mode: Mode;
    ok: boolean;
    reason?: string;
    codes?: string[];
}

const REASONS: Record<string, string> = {
    missing: 'No token was sent: the widget had not finished or could not run.',
    invalid: 'Cloudflare refused the token.',
    spent: 'The token was already used. Each one works once.',
    action: 'The token was made for another form.',
    hostname: 'The token was made on another site.',
    unavailable: 'Cloudflare could not be reached.',
};

/** The forms the check guards. */
const GUARDED = [
    'Signing in, with a password or a link',
    'Creating an account',
    'Resetting a password',
    'Asking for the verification mail again',
    'Opening a protected post',
    'Commenting without an account',
    'The form on a landing page',
    'Newsletter and status page sign-ups, in Pro',
];

const CODE = [
    '// The page',
    "import { useTurnstile } from '@ottabase/ui/turnstile';",
    '',
    "const human = useTurnstile('contact');",
    '',
    "const send = async () => api('/api/contact', {",
    "    method: 'POST',",
    '    headers: await human.headers(),',
    '    body: { message },',
    '});',
    '',
    '// {human.widget} goes above the button',
    '',
    '// The route',
    'const denied = await guardPublicForm(request, env, {',
    "    action: 'contact',",
    '    key: `contact:${ip}`,',
    "    unreachable: 'refuse',",
    '});',
    'if (denied) return denied;',
].join('\n');

export function CloudflareTurnstileDemoPage() {
    const appKey = turnstileSiteKey();
    const modes = appKey
        ? [
              {
                  value: 'app' as Mode,
                  label: "This app's keys",
                  siteKey: appKey,
                  hint: 'You, checked for real with the keys of this app.',
              },
              ...MODES,
          ]
        : MODES;
    const [mode, setMode] = useState<Mode>(modes[0].value);
    const current = modes.find((entry) => entry.value === mode) ?? modes[0];

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="A bot check that people hardly notice, on every form a stranger can send. The server has the last word."
                actions={
                    appKey ? (
                        <StatusChip tone="green">On in this app</StatusChip>
                    ) : (
                        <StatusChip tone="smoke">Off in this app</StatusChip>
                    )
                }
            />

            <Stage
                title="Send the form as somebody else"
                description={
                    appKey
                        ? 'Pick who is at the keyboard, let the check run, then submit.'
                        : 'Pick who is at the keyboard, let the check run, then submit. Cloudflare’s test keys work anywhere, on your machine too.'
                }
                code={CODE}
                controls={
                    <>
                        <StageControl label="Key" htmlFor="turnstile-mode">
                            <NativeSelect
                                id="turnstile-mode"
                                value={mode}
                                onChange={(event) => setMode(event.target.value as Mode)}
                            >
                                {modes.map((entry) => (
                                    <NativeSelectOption key={entry.value} value={entry.value}>
                                        {entry.label}
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        </StageControl>
                        <p className="text-sm text-muted-foreground">{current.hint}</p>
                    </>
                }
            >
                {/* Keyed by mode: a new key is a new widget. */}
                <DemoForm key={current.value} mode={current.value} siteKey={current.siteKey} />
            </Stage>

            <section className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <div className="flex flex-col gap-2">
                    <h2 className="text-xl font-semibold tracking-[-0.03em]">Where it already stands</h2>
                    <p className="max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
                        Each form has a name of its own, so a token made on one is refused by the others. People who are
                        signed in skip the check where the form allows it.
                    </p>
                    {!appKey && (
                        <p className="max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
                            It is off until this app has both of its keys:{' '}
                            <code className="font-mono text-[0.8125rem] text-foreground">TURNSTILE_SITE_KEY</code> in
                            wrangler.jsonc and the secret{' '}
                            <code className="font-mono text-[0.8125rem] text-foreground">TURNSTILE_SECRET_KEY</code>.
                            Until then every form works without it.
                        </p>
                    )}
                </div>
                <ul className="grid self-start text-sm sm:grid-cols-2 sm:gap-x-10">
                    {GUARDED.map((form) => (
                        <li key={form} className="border-t py-2.5">
                            {form}
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

type Step = 'ahead' | 'now' | 'good' | 'bad';

function DemoForm({ mode, siteKey }: { mode: Mode; siteKey: string | null }) {
    const human = useTurnstile('demo', { siteKey, appearance: 'always', waitMs: 5000 });
    const [message, setMessage] = useState('Can you print on cork?');
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const submit = async () => {
        setBusy(true);
        setError(null);
        setVerdict(null);
        try {
            const { data } = await api<{ data: Verdict }>('/api/cloudflare/turnstile', {
                method: 'POST',
                headers: await human.headers(),
                body: { mode },
            });
            setVerdict(data);
        } catch (err) {
            setError(isApiError(err) ? err.message : 'The request failed. Check your connection.');
        } finally {
            setBusy(false);
        }
    };

    // With no token there is nothing to take along, and the server refuses without asking
    const none = verdict?.reason === 'missing';
    const sent = busy || verdict !== null;
    const steps: { title: string; text: string; step: Step }[] = [
        {
            title: 'The browser gets a token',
            text: 'Cloudflare looks at the visitor, not at a puzzle.',
            step: none ? 'bad' : sent ? 'good' : 'ahead',
        },
        {
            title: 'The form takes it along',
            text: 'In a header, next to the message.',
            step: none ? 'ahead' : verdict ? 'good' : busy ? 'now' : 'ahead',
        },
        {
            title: 'The server asks Cloudflare',
            text: 'Only then is the message read.',
            step: !verdict || none ? 'ahead' : verdict.ok ? 'good' : 'bad',
        },
    ];

    return (
        <div className="grid w-full max-w-4xl grid-cols-[minmax(0,1fr)] items-start gap-x-12 gap-y-8 lg:grid-cols-2">
            <form
                // The widget is 300 px wide at the least, so a phone gives it the whole stage
                className="flex flex-col gap-4 sm:rounded-xl sm:border sm:bg-card sm:p-5 sm:shadow-sm"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (!busy) void submit();
                }}
            >
                <Field>
                    <FieldLabel htmlFor="turnstile-message">Ask the shop</FieldLabel>
                    <Textarea
                        id="turnstile-message"
                        rows={2}
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                    />
                </Field>
                {/* The widget's own height, held so the button does not jump when it arrives */}
                <div className="min-h-[65px]">{human.widget}</div>
                <Button type="submit" loading={busy}>
                    Submit
                </Button>
            </form>

            <div className="flex flex-col gap-5">
                <ol className="flex flex-col">
                    {steps.map(({ title, text, step }, index) => (
                        <li key={title} className="relative flex gap-3.5 pb-5 last:pb-0">
                            {index < steps.length - 1 && (
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'absolute bottom-1 left-3 top-7 w-px transition duration-slow ease-theme',
                                        steps[index + 1].step === 'ahead' ? 'bg-border' : 'bg-input',
                                    )}
                                />
                            )}
                            <span
                                className={cn(
                                    'grid size-6 shrink-0 place-items-center rounded-full border bg-card text-xs font-medium tabular-nums text-muted-foreground transition duration-normal ease-theme',
                                    step === 'good' && 'border-success-line bg-success-soft text-success-text',
                                    step === 'bad' &&
                                        'border-destructive-line bg-destructive-soft text-destructive-text',
                                )}
                            >
                                {step === 'good' ? (
                                    <Check className="draw-in size-3.5" aria-label="Done" />
                                ) : step === 'bad' ? (
                                    <X className="draw-in size-3.5" aria-label="Stopped here" />
                                ) : step === 'now' ? (
                                    <Spinner className="size-3.5" />
                                ) : (
                                    index + 1
                                )}
                            </span>
                            <div className="flex flex-col gap-0.5 text-sm">
                                <p className="font-medium leading-6">{title}</p>
                                <p className="text-muted-foreground">{text}</p>
                            </div>
                        </li>
                    ))}
                </ol>
                <div className="min-h-24 border-t border-input pt-4" aria-live="polite">
                    {error ? (
                        <Alert variant="destructive">
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    ) : verdict ? (
                        <div className="flex animate-in flex-col items-start gap-1.5 duration-normal ease-theme fade-in">
                            <StatusChip tone={verdict.ok ? 'green' : 'red'}>
                                {verdict.ok ? 'Passed' : 'Failed'}
                            </StatusChip>
                            <p className="text-sm font-medium">
                                {verdict.ok
                                    ? 'A person. The message goes through.'
                                    : 'Turned away. The form answers 403.'}
                            </p>
                            {!verdict.ok && verdict.reason && (
                                <p className="text-sm text-muted-foreground">
                                    {REASONS[verdict.reason] ?? verdict.reason}
                                </p>
                            )}
                            {verdict.codes && verdict.codes.length > 0 && (
                                <p className="font-mono text-[0.8125rem] text-muted-foreground">
                                    {verdict.codes.join(', ')}
                                </p>
                            )}
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {busy ? 'Waiting for the answer.' : 'The answer shows here.'}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
