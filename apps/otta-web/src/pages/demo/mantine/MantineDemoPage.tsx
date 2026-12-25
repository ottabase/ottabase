import * as Mantine from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import * as Kit from '@ottabase/ui';
import type { MantineThemePreset } from '@ottabase/ui-mantine';
import { useAtom } from 'jotai';
import { useState, type CSSProperties, type ReactNode } from 'react';
import '../../home/home.css';
import { PAINTS, type Paint } from '../../home/OttabaseHero';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { MANTINE_SCOPE, mantineThemePresetAtom } from './MantineLayout';

const LOOKS: Record<MantineThemePreset, string> = {
    app: 'This app',
    'mantine-slate': 'Slate',
    'mantine-graphite': 'Graphite',
    'mantine-azure': 'Azure',
    'mantine-aurora': 'Aurora',
    'mantine-artisan': 'Artisan',
};
const PAPERS = ['Cotton, 600 gsm', 'Handmade, deckle edge', 'Board, warm grey'];
const LEAF = { '--primary': 'var(--app-primary)' } as CSSProperties;
const STAGES = ['Proof', 'Press', 'Packed'];

/** One order, held once and shown by both sides: change it on the left and the right follows. */
function useOrder() {
    const [name, setName] = useState('Wedding invitations');
    const [paper, setPaper] = useState(PAPERS[0]);
    const [rush, setRush] = useState(true);
    const [depth, setDepth] = useState(60);
    const [stage, setStage] = useState(STAGES[1]);
    return { name, setName, paper, setPaper, rush, setRush, depth, setDepth, stage, setStage };
}
type Order = ReturnType<typeof useOrder>;

export function MantineDemoPage() {
    const [look, setLook] = useAtom(mantineThemePresetAtom);
    const [paint, setPaint] = useState<Paint>('leaf');
    const order = useOrder();

    const code = [
        "import { ProviderUIMantine } from '@ottabase/ui-mantine';",
        "import { Select, TextInput } from '@mantine/core';",
        "import { useTheme } from 'next-themes';",
        '',
        '// Around the one route that needs it, never around the app',
        'export function MantineRoute({ children }) {',
        '    const { resolvedTheme } = useTheme();',
        '    return (',
        look === 'app'
            ? "        <ProviderUIMantine colorScheme={resolvedTheme === 'dark' ? 'dark' : 'light'}>"
            : `        <ProviderUIMantine colorScheme={resolvedTheme === 'dark' ? 'dark' : 'light'} baseTheme="${look}">`,
        '            {children}',
        '        </ProviderUIMantine>',
        '    );',
        '}',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="A second library, for the part the kit does not have. It wears your brand, and it stays on the page that asked for it." />

            {/* Mantine's variables live here, inside the paint, so they pick up its colours. The leaf paint adds nothing of
                its own, so its swatch has to ask for the app's colour from outside. */}
            <div style={{ '--app-primary': 'var(--primary)' } as CSSProperties} className="contents">
                <div {...{ [MANTINE_SCOPE]: '' }} data-paint={paint} className="flex flex-col gap-12">
                    <Stage
                        title="The same order, twice"
                        description="Two libraries, one brand. Change either side and the other follows. Then change the brand."
                        code={code}
                        controls={
                            <>
                                <StageControl label="Brand">
                                    <div role="group" aria-label="Brand" className="flex items-center">
                                        {PAINTS.map((option) => (
                                            <button
                                                key={option.id}
                                                type="button"
                                                data-paint={option.id}
                                                style={option.id === 'leaf' ? LEAF : undefined}
                                                aria-label={option.name}
                                                title={option.name}
                                                aria-pressed={paint === option.id}
                                                onClick={() => setPaint(option.id)}
                                                className="group flex size-9 items-center justify-center rounded-full"
                                            >
                                                <span className="size-5 rounded-full bg-primary ring-2 ring-transparent ring-offset-2 ring-offset-card transition duration-normal ease-theme group-hover:scale-110 group-aria-pressed:ring-primary" />
                                            </button>
                                        ))}
                                    </div>
                                </StageControl>
                                <StageControl label="Mantine wears" htmlFor="mantine-look">
                                    <Kit.NativeSelect
                                        id="mantine-look"
                                        value={look}
                                        onChange={(event) => setLook(event.target.value as MantineThemePreset)}
                                    >
                                        {Object.entries(LOOKS).map(([value, label]) => (
                                            <Kit.NativeSelectOption key={value} value={value}>
                                                {label}
                                            </Kit.NativeSelectOption>
                                        ))}
                                    </Kit.NativeSelect>
                                </StageControl>
                            </>
                        }
                    >
                        <div className="grid w-full max-w-4xl gap-8 md:grid-cols-2">
                            <Side from="@ottabase/ui">
                                <KitOrder order={order} />
                            </Side>
                            <Side from="@mantine/core">
                                <MantineOrder order={order} />
                            </Side>
                        </div>
                    </Stage>

                    <Stage
                        title="What you would come here for"
                        description="Parts Mantine has and the kit does not, in the same brand."
                        code={[
                            "import { AngleSlider, RingProgress, Stepper } from '@mantine/core';",
                            '',
                            `<Stepper active={${STAGES.indexOf(order.stage)}}>`,
                            ...STAGES.map((stage) => `    <Stepper.Step label="${stage}" />`),
                            '</Stepper>',
                            `<RingProgress sections={[{ value: ${order.depth}, color: 'hsl(var(--primary))' }]} />`,
                            '<AngleSlider value={angle} onChange={setAngle} />',
                        ].join('\n')}
                    >
                        <OnlyHere order={order} />
                    </Stage>
                </div>
            </div>

            <section aria-labelledby="which" className="flex flex-col gap-4">
                <h2 id="which" className="text-xl font-semibold tracking-[-0.03em]">
                    Which one to take
                </h2>
                <dl className="divide-y border-y text-sm">
                    {[
                        ['Anything the kit has', 'The kit', 'It is loaded already, and every other page uses it.'],
                        [
                            'One part it does not have',
                            'Mantine',
                            'On that route alone. The rest of the app never loads it.',
                        ],
                        [
                            'A screen you bring from a Mantine app',
                            'Mantine',
                            'It works as it is and takes your brand. Move it over later, or never.',
                        ],
                        [
                            'A dialog, a menu or a notice',
                            'The kit',
                            'Two libraries that both trap the focus get in each other’s way.',
                        ],
                    ].map(([need, take, because]) => (
                        <div
                            key={need}
                            className="grid gap-x-8 gap-y-0.5 py-3 sm:grid-cols-[minmax(0,1.2fr)_6rem_minmax(0,2fr)]"
                        >
                            <dt className="font-medium">{need}</dt>
                            <dd className="font-medium text-primary">{take}</dd>
                            <dd className="text-muted-foreground">{because}</dd>
                        </div>
                    ))}
                </dl>
            </section>

            <Facts
                items={[
                    {
                        title: 'It leaves nothing behind',
                        text: 'Mantine normally restyles the body, the buttons and the fields of the whole page. This provider leaves that part out.',
                    },
                    {
                        title: 'Light and dark come from you',
                        text: 'Pass it the theme the app is in. It keeps none of its own, so the two can never disagree.',
                    },
                    {
                        title: 'Or a look of its own',
                        text: 'Five complete themes come with the package, for a screen that should not look like the rest.',
                    },
                ]}
            />
        </div>
    );
}

function Side({ from, children }: { from: string; children: ReactNode }) {
    return (
        <section aria-label={from} className="flex min-w-0 flex-col gap-3">
            <h3 className="font-mono text-[0.8125rem] text-muted-foreground">{from}</h3>
            <div className="flex flex-1 flex-col rounded-xl border bg-card p-5 shadow-sm">{children}</div>
        </section>
    );
}

function KitOrder({ order }: { order: Order }) {
    return (
        <div className="flex flex-1 flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
                <h4 className="text-lg font-semibold tracking-[-0.03em]">FH-1042</h4>
                <Kit.Badge>New</Kit.Badge>
            </div>
            <Kit.Field>
                <Kit.FieldLabel htmlFor="kit-name">Name</Kit.FieldLabel>
                <Kit.Input id="kit-name" value={order.name} onChange={(event) => order.setName(event.target.value)} />
            </Kit.Field>
            <Kit.Field>
                <Kit.FieldLabel htmlFor="kit-paper">Paper</Kit.FieldLabel>
                <Kit.Select value={order.paper} onValueChange={order.setPaper}>
                    <Kit.SelectTrigger id="kit-paper">
                        <Kit.SelectValue />
                    </Kit.SelectTrigger>
                    <Kit.SelectContent>
                        {PAPERS.map((paper) => (
                            <Kit.SelectItem key={paper} value={paper}>
                                {paper}
                            </Kit.SelectItem>
                        ))}
                    </Kit.SelectContent>
                </Kit.Select>
            </Kit.Field>
            <Kit.ToggleGroup
                type="single"
                value={order.stage}
                onValueChange={(next) => next && order.setStage(next)}
                aria-label="Stage"
                className="w-full [&>button]:flex-1"
            >
                {STAGES.map((stage) => (
                    <Kit.ToggleGroupItem key={stage} value={stage}>
                        {stage}
                    </Kit.ToggleGroupItem>
                ))}
            </Kit.ToggleGroup>
            <div className="flex flex-col gap-3">
                <span className="text-sm font-medium">Depth of the impression</span>
                <Kit.Slider
                    aria-label="Depth of the impression"
                    value={[order.depth]}
                    onValueChange={([next]) => order.setDepth(next)}
                />
            </div>
            <div className="flex items-center gap-2.5 text-sm">
                <Kit.Switch id="kit-rush" checked={order.rush} onCheckedChange={order.setRush} />
                <label htmlFor="kit-rush">Rush job</label>
            </div>
            <div className="mt-auto flex gap-2 pt-1">
                <Kit.Button>Save the order</Kit.Button>
                <Kit.Button variant="outline">Print a slip</Kit.Button>
            </div>
        </div>
    );
}

function MantineOrder({ order }: { order: Order }) {
    return (
        <div className="flex flex-1 flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
                <Mantine.Title order={4} size="h4">
                    FH-1042
                </Mantine.Title>
                <Mantine.Badge variant="light">New</Mantine.Badge>
            </div>
            <Mantine.TextInput
                label="Name"
                value={order.name}
                onChange={(event) => order.setName(event.currentTarget.value)}
            />
            <Mantine.Select
                label="Paper"
                data={PAPERS}
                value={order.paper}
                onChange={(next) => next && order.setPaper(next)}
                allowDeselect={false}
                // Inside the scope, where the variables are
                comboboxProps={{ withinPortal: false }}
            />
            <Mantine.SegmentedControl
                fullWidth
                data={STAGES}
                value={order.stage}
                onChange={order.setStage}
                aria-label="Stage"
            />
            <div className="flex flex-col gap-3">
                <span className="text-sm font-medium">Depth of the impression</span>
                <Mantine.Slider
                    thumbLabel="Depth of the impression"
                    size="sm"
                    value={order.depth}
                    onChange={order.setDepth}
                />
            </div>
            <Mantine.Switch
                label="Rush job"
                checked={order.rush}
                onChange={(event) => order.setRush(event.currentTarget.checked)}
            />
            <div className="mt-auto flex gap-2 pt-1">
                <Mantine.Button>Save the order</Mantine.Button>
                <Mantine.Button variant="default">Print a slip</Mantine.Button>
            </div>
        </div>
    );
}

function OnlyHere({ order }: { order: Order }) {
    const [angle, setAngle] = useState(24);
    const narrow = useMediaQuery('(max-width: 40em)');
    return (
        <div className="flex w-full max-w-4xl flex-col items-center gap-10">
            <Mantine.Stepper
                active={STAGES.indexOf(order.stage)}
                onStepClick={(step) => order.setStage(STAGES[step] ?? STAGES[0])}
                size="sm"
                orientation={narrow ? 'vertical' : 'horizontal'}
                className="max-w-2xl sm:w-full"
            >
                <Mantine.Stepper.Step label="Proof" description="Marie says yes" />
                <Mantine.Stepper.Step label="Press" description="Two passes" />
                <Mantine.Stepper.Step label="Packed" description="In tissue" />
            </Mantine.Stepper>
            <div className="flex flex-wrap items-center justify-center gap-x-16 gap-y-8">
                <Mantine.RingProgress
                    size={132}
                    thickness={12}
                    roundCaps
                    rootColor="hsl(var(--secondary))"
                    sections={[{ value: order.depth, color: 'hsl(var(--primary))' }]}
                    label={
                        <p className="text-center font-heading text-2xl font-semibold tabular-nums tracking-[-0.03em]">
                            {order.depth}%
                        </p>
                    }
                />
                <div className="flex items-center gap-6">
                    <Mantine.AngleSlider
                        aria-label="Angle of the stamp"
                        size={92}
                        thumbSize={12}
                        formatLabel={(degrees) => `${degrees}°`}
                        value={angle}
                        onChange={setAngle}
                    />
                    <span
                        className="rounded-md border-2 border-primary px-4 py-2 font-heading text-lg font-semibold tracking-[-0.02em] text-primary"
                        style={{ rotate: `${angle > 180 ? angle - 360 : angle}deg` }}
                    >
                        Approved
                    </span>
                </div>
            </div>
        </div>
    );
}
