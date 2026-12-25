import { registerAppEmailTemplates } from '@/email/templates';
import { listEmailTemplates, renderEmail } from '@ottabase/email';
import {
    Button,
    cn,
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
    ColorInput,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    Input,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { sanitizeBlockHtml } from '@ottabase/utils/sanitize';
import { Link } from '@tanstack/react-router';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { literal } from '../cloudflare/literal';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { MAILS, type Draft } from './mails';
import { SteadyFrame } from './SteadyFrame';

registerAppEmailTemplates();

const TEMPLATES: Record<string, string> = { default: 'Card', minimalist: 'Letter' };
/** Below 480 px a mail puts on its phone clothes, and this is the width of a phone. */
const PHONE = 375;
/** The least a mail gets on a computer: its 600 px column and the ground around it. */
const DESK = 680;
const COLOURS = ['#0c7a4e', '#8f2f22', '#1f5fbf', '#7a5200', '#8a2a6b', '#0c1713'];

type Scheme = 'light' | 'dark';

/** The mail follows the reader's own light or dark, so the preview has to answer that question for it. Only the preview. */
function inScheme(html: string, scheme: Scheme): string {
    return html
        .replaceAll('@media (prefers-color-scheme: dark)', scheme === 'dark' ? '@media all' : '@media not all')
        .replaceAll('color-scheme: light dark', `color-scheme: ${scheme}`)
        .replaceAll('content="light dark"', `content="${scheme}"`);
}

/** The values in a piece of JSON, or null while it is not one. */
function parseValues(text: string): Record<string, unknown> | null {
    try {
        const parsed: unknown = JSON.parse(text);
        return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
}

/** A string for the code panel: in quotes, or in backticks when it has lines. */
const inCode = (text: string) => (text.includes('\n') ? `\`${text.replace(/[\\`]|\$\{/g, '\\$&')}\`` : literal(text));

/** What a mail comes to, or why it does not come to anything yet. A half-typed tag is normal while somebody writes. */
function compose(draft: Draft, template: string, colour: string | null) {
    try {
        const mail = renderEmail({
            template,
            subject: draft.subject,
            variables: { ...(colour ? { primaryColorHex: colour } : {}), ...draft.values },
            content: {
                header: sanitizeBlockHtml(draft.header),
                body: sanitizeBlockHtml(draft.body),
                footer: sanitizeBlockHtml(draft.footer),
            },
        });
        return { mail, problem: null };
    } catch (failure) {
        return {
            mail: null,
            problem: failure instanceof Error ? failure.message : 'The mail could not be made.',
        };
    }
}

export function EmailDemoPage() {
    const templates = useMemo(() => listEmailTemplates(), []);
    const [template, setTemplate] = useState(templates[0] ?? 'default');
    const [open, setOpen] = useState(MAILS[0].id);
    const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
        Object.fromEntries(MAILS.map((mail) => [mail.id, mail.draft])),
    );
    const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 639px)').matches);
    const [scheme, setScheme] = useState<Scheme>('light');
    const [colour, setColour] = useState<string | null>(COLOURS[0]);

    const inbox = useMemo(
        () => MAILS.map((mail) => ({ ...mail, ...compose(drafts[mail.id], template, colour) })),
        [drafts, template, colour],
    );
    const current = inbox.find((mail) => mail.id === open) ?? inbox[0];
    const draft = drafts[current.id];
    const changed = JSON.stringify(draft) !== JSON.stringify(current.draft);

    // While a tag is half-typed the last whole mail stays up
    const [last, setLast] = useState<Record<string, typeof current.mail>>({});
    if (current.mail && current.mail !== last[current.id]) setLast({ ...last, [current.id]: current.mail });
    const mail = current.mail ?? last[current.id];

    const write = (part: Partial<Draft>) =>
        setDrafts((all) => ({ ...all, [current.id]: { ...all[current.id], ...part } }));
    const setValue = (name: string, value: string) =>
        write({ values: { ...draft.values, [name]: value }, json: undefined });
    const json = draft.json ?? JSON.stringify(draft.values, null, 2);
    const broken = draft.json !== undefined && parseValues(draft.json) === null;

    const app = String(draft.values.appName ?? 'Your app');
    const code = [
        "import { renderEmail } from '@ottabase/email';",
        '',
        'const { subject, html, text } = renderEmail({',
        `    template: '${template}',`,
        `    subject: ${inCode(draft.subject)},`,
        '    content: {',
        `        header: ${inCode(draft.header)},`,
        `        body: ${inCode(draft.body)},`,
        `        footer: ${inCode(draft.footer)},`,
        '    },',
        `    variables: ${JSON.stringify(colour ? { primaryColorHex: colour, ...draft.values } : draft.values, null, 4).replace(/\n/g, '\n    ')},`,
        '});',
        '',
        "await mailer.send({ from: 'orders@fernhill.example', to, subject, html, text });",
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Write the words once. The template makes a mail that holds up in every client, in the dark, on a phone and in plain text." />

            <Stage
                title="Change a word and the mail changes"
                description="Three mails an app sends. Pick one, edit it, and read it the way it arrives."
                code={code}
                language="ts"
                bleed
                controls={
                    <>
                        <StageControl label="Template">
                            <ToggleGroup
                                type="single"
                                value={template}
                                onValueChange={(next) => next && setTemplate(next)}
                                aria-label="Template"
                            >
                                {templates.map((name) => (
                                    <ToggleGroupItem key={name} value={name}>
                                        {TEMPLATES[name] ?? name}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Read on">
                            <ToggleGroup
                                type="single"
                                value={phone ? 'phone' : 'desk'}
                                onValueChange={(next) => next && setPhone(next === 'phone')}
                                aria-label="Read on"
                            >
                                <ToggleGroupItem value="desk">A computer</ToggleGroupItem>
                                <ToggleGroupItem value="phone">A phone</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="In the">
                            <ToggleGroup
                                type="single"
                                value={scheme}
                                onValueChange={(next) => next && setScheme(next as Scheme)}
                                aria-label="In the"
                            >
                                <ToggleGroupItem value="light">Light</ToggleGroupItem>
                                <ToggleGroupItem value="dark">Dark</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                    </>
                }
            >
                <div className="grid xl:h-[46rem] xl:grid-cols-[20rem_minmax(0,1fr)] xl:grid-rows-[auto_minmax(0,1fr)]">
                    <ul aria-label="Inbox" className="divide-y border-b bg-card xl:border-r">
                        {inbox.map((one) => (
                            <li key={one.id}>
                                <button
                                    type="button"
                                    aria-pressed={one.id === current.id}
                                    onClick={() => setOpen(one.id)}
                                    className="flex w-full flex-col gap-0.5 px-4 py-2.5 text-left transition duration-fast ease-theme hover:bg-muted focus-visible:-outline-offset-2 aria-pressed:bg-accent"
                                >
                                    <span className="flex w-full items-baseline justify-between gap-3 text-sm">
                                        <span className="truncate font-medium">{one.label}</span>
                                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                            {one.time}
                                        </span>
                                    </span>
                                    <span className="w-full truncate text-[0.8125rem] text-muted-foreground">
                                        {one.mail ? one.mail.subject || 'No subject' : 'Not finished'}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>

                    <div className="flex min-w-0 flex-col border-b xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:h-[46rem] xl:border-b-0">
                        <header className="flex min-h-20 shrink-0 items-center gap-3.5 border-b bg-card px-4 py-3 sm:px-6">
                            <span
                                aria-hidden="true"
                                className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold"
                            >
                                {app.trim().charAt(0).toUpperCase() || '?'}
                            </span>
                            <div className="min-w-0">
                                <h3 className="break-words font-heading text-base font-semibold leading-snug tracking-[-0.02em]">
                                    {mail?.subject || 'No subject'}
                                </h3>
                                <p className="truncate text-[0.8125rem] text-muted-foreground">
                                    {app}, orders@fernhill.example
                                </p>
                            </div>
                        </header>
                        <div className="grid min-h-0 flex-1 xl:grid-rows-[minmax(0,1fr)_13rem] min-[90rem]:grid-cols-[minmax(0,1fr)_17rem] min-[90rem]:grid-rows-1">
                            <div className="flex min-h-[34rem] min-w-0 justify-center overflow-hidden xl:min-h-0">
                                <div
                                    className={cn(
                                        'w-full transition-[max-width] duration-slow ease-theme',
                                        phone && 'border-x',
                                    )}
                                    style={{ maxWidth: phone ? PHONE : 2000 }}
                                >
                                    <SteadyFrame
                                        title={`The mail: ${mail?.subject ?? ''}`}
                                        html={inScheme(mail?.html ?? '', scheme)}
                                        width={phone ? PHONE : DESK}
                                    />
                                </div>
                            </div>
                            <section
                                aria-labelledby="mail-text"
                                className="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto border-t bg-card p-5 min-[90rem]:border-l min-[90rem]:border-t-0"
                            >
                                <h3 id="mail-text" className="text-sm font-medium">
                                    In plain text
                                </h3>
                                <p className="whitespace-pre-wrap break-words font-mono text-[0.8125rem] leading-relaxed text-muted-foreground">
                                    {mail?.text}
                                </p>
                            </section>
                        </div>
                    </div>

                    <div className="min-h-0 min-w-0 overflow-y-auto bg-card p-4 xl:border-r">
                        <FieldGroup className="gap-4">
                            <Field>
                                <div className="flex min-h-7 items-center justify-between">
                                    <FieldLabel htmlFor="mail-subject">Subject</FieldLabel>
                                    {changed && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="-mr-2 h-7 px-2"
                                            onClick={() => write({ json: undefined, ...current.draft })}
                                        >
                                            <RotateCcw />
                                            Start over
                                        </Button>
                                    )}
                                </div>
                                <Input
                                    id="mail-subject"
                                    value={draft.subject}
                                    onChange={(event) => write({ subject: event.target.value })}
                                />
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="mail-header">Heading</FieldLabel>
                                <Input
                                    id="mail-header"
                                    value={draft.header}
                                    onChange={(event) => write({ header: event.target.value })}
                                />
                            </Field>
                            <Field data-invalid={current.problem ? true : undefined}>
                                <FieldLabel htmlFor="mail-body">Words</FieldLabel>
                                <Textarea
                                    id="mail-body"
                                    rows={7}
                                    value={draft.body}
                                    aria-invalid={current.problem ? true : undefined}
                                    onChange={(event) => write({ body: event.target.value })}
                                    className="font-mono text-[0.8125rem]"
                                    spellCheck={false}
                                />
                                {current.problem ? (
                                    <FieldError>{current.problem}</FieldError>
                                ) : (
                                    <FieldDescription>
                                        A paragraph with nothing but a link becomes the button.
                                    </FieldDescription>
                                )}
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="mail-footer">Small print</FieldLabel>
                                <Textarea
                                    id="mail-footer"
                                    rows={3}
                                    value={draft.footer}
                                    onChange={(event) => write({ footer: event.target.value })}
                                    className="font-mono text-[0.8125rem]"
                                    spellCheck={false}
                                />
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="mail-colour">Colour</FieldLabel>
                                <ColorInput
                                    id="mail-colour"
                                    aria-label="Colour"
                                    value={colour}
                                    onChange={setColour}
                                    swatches={COLOURS}
                                />
                            </Field>
                            <div className="flex flex-col gap-3 border-t pt-4">
                                <p className="text-sm font-medium">What fills the gaps</p>
                                {Object.entries(draft.values)
                                    .filter(([, value]) => typeof value === 'string')
                                    .map(([name, value]) => (
                                        <div
                                            key={name}
                                            className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2"
                                        >
                                            <label
                                                htmlFor={`value-${name}`}
                                                className="truncate font-mono text-[0.8125rem] text-muted-foreground"
                                                title={`{{${name}}}`}
                                            >
                                                {name}
                                            </label>
                                            <Input
                                                id={`value-${name}`}
                                                value={String(value)}
                                                onChange={(event) => setValue(name, event.target.value)}
                                                className="h-8 text-[0.8125rem]"
                                            />
                                        </div>
                                    ))}
                                <Collapsible>
                                    <CollapsibleTrigger asChild>
                                        <Button variant="ghost" size="sm" className="group/json -ml-3 w-fit">
                                            <ChevronRight className="transition duration-normal ease-theme group-data-[state=open]/json:rotate-90" />
                                            As JSON
                                        </Button>
                                    </CollapsibleTrigger>
                                    <CollapsibleContent>
                                        <Field data-invalid={broken ? true : undefined}>
                                            <Textarea
                                                aria-label="Values as JSON"
                                                rows={7}
                                                value={json}
                                                aria-invalid={broken ? true : undefined}
                                                onChange={(event) => {
                                                    const text = event.target.value;
                                                    // The mail keeps the last values that made sense
                                                    write({
                                                        json: text,
                                                        values: parseValues(text) ?? draft.values,
                                                    });
                                                }}
                                                className="font-mono text-[0.8125rem]"
                                                spellCheck={false}
                                            />
                                            {broken && (
                                                <FieldError>
                                                    This is not whole yet: names and values, between braces.
                                                </FieldError>
                                            )}
                                        </Field>
                                    </CollapsibleContent>
                                </Collapsible>
                            </div>
                        </FieldGroup>
                    </div>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Gaps are safe',
                        text: (
                            <>
                                <code className="font-mono text-[0.8125rem]">{'{{name}}'}</code> is escaped, three
                                braces let HTML through, and{' '}
                                <code className="font-mono text-[0.8125rem]">{'{{#if name}}'}</code> asks first.
                            </>
                        ),
                    },
                    {
                        title: 'Your brand is on it',
                        text: 'The logo, the name and the colour come from the brand kit, so a new one reaches the mail as well.',
                    },
                    {
                        title: 'Nothing is sent from here',
                        text: (
                            <>
                                To send a test and see whether the provider is well, go to{' '}
                                <Link
                                    to="/admin/infrastructure/email"
                                    className="link-line font-medium text-foreground"
                                >
                                    Email in Admin
                                </Link>
                                .
                            </>
                        ),
                    },
                ]}
            />
        </div>
    );
}
