import { DirectoryGroup, DirectoryRow } from '@/components/Directory';
import { cn, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import {
    Archive,
    Bot,
    Camera,
    Cloud,
    Database,
    Gauge,
    ImageDown,
    ListOrdered,
    ScanFace,
    type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { DEMO_ACCOUNT_GATES } from '../demoAccountGates';
import { DEMO_ITEMS } from '../demoItems';
import { FreeAccountBadge } from '../FreeAccountBadge';
import { Facts, Stage } from '../Stage';

/** Which of them stand together. What each is called, and its icon, is in demoItems.ts, as in the rail. */
const GROUPS: { id: string; label: string; demos: string[] }[] = [
    { id: 'keep', label: 'Keep things', demos: ['d1', 'kv', 'r2', 'hyperdrive'] },
    { id: 'files', label: 'Files and pictures', demos: ['file-upload', 'images', 'pdf', 'screenshot'] },
    { id: 'work', label: 'Get work done', demos: ['queues', 'realtime', 'ai'] },
    { id: 'guard', label: 'Guard the door', demos: ['rate-limiting', 'turnstile'] },
];
const demo = (slug: string) => DEMO_ITEMS.filter(({ to }) => to === `/demo/cloudflare/${slug}`);

const DOOR = {
    limit: { name: 'Rate limiting', icon: Gauge },
    turnstile: { name: 'Turnstile', icon: ScanFace },
} as const;
const BEHIND = {
    d1: { name: 'D1', icon: Database },
    r2: { name: 'R2', icon: Archive },
    images: { name: 'Images', icon: ImageDown },
    queue: { name: 'Queues', icon: ListOrdered },
    ai: { name: 'AI Gateway', icon: Bot },
    browser: { name: 'Browser', icon: Camera },
} as const;
type Service = keyof typeof DOOR | keyof typeof BEHIND;

/** What one ordinary request touches in this app, in order. */
const STORIES: Record<string, { label: string; steps: [Service, string][] }> = {
    signIn: {
        label: 'Someone signs in',
        steps: [
            ['limit', 'counts the tries'],
            ['turnstile', 'says whether it is a person'],
            ['d1', 'has the account and keeps the session'],
        ],
    },
    upload: {
        label: 'A picture is uploaded',
        steps: [
            ['limit', 'lets sixty a minute through'],
            ['r2', 'keeps the original'],
            ['images', 'makes three smaller copies'],
            ['d1', 'notes whose it is'],
        ],
    },
    publish: {
        label: 'A post is published',
        steps: [
            ['d1', 'keeps the post and its date'],
            ['queue', 'tells the webhooks, after you have your answer'],
        ],
    },
    ask: {
        label: 'You ask the assistant',
        steps: [
            ['limit', 'allows three questions a minute'],
            ['ai', 'reads the question'],
            ['d1', 'has the records it looks up, as you'],
        ],
    },
    print: {
        label: 'An invoice is printed',
        steps: [
            ['limit', 'counts the prints'],
            ['browser', 'opens the page and prints it'],
        ],
    },
};

export function CloudflareDemoIndexPage() {
    const [story, setStory] = useState('signIn');
    const { steps } = STORIES[story];
    const turn = (service: Service) => steps.findIndex(([one]) => one === service);

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="One Worker and what stands around it. Open any of them to use it and to see the code that calls it." />

            <Stage
                title="What one request touches"
                controls={
                    <ToggleGroup
                        type="single"
                        value={story}
                        onValueChange={(next) => next && setStory(next)}
                        aria-label="What happens"
                        className="max-w-full justify-start overflow-x-auto [scrollbar-width:none]"
                    >
                        {Object.entries(STORIES).map(([id, one]) => (
                            <ToggleGroupItem key={id} value={id}>
                                {one.label}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                }
            >
                <div className="grid w-full max-w-4xl items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <div aria-hidden="true" className="flex flex-col">
                        <div className="mx-auto grid w-2/3 grid-cols-2 gap-2 sm:gap-3">
                            {Object.entries(DOOR).map(([id, service]) => (
                                <Node key={`${story}-${id}`} {...service} turn={turn(id as Service)} line="below" />
                            ))}
                        </div>
                        <div className="flex h-14 items-center justify-center gap-2.5 rounded-xl border border-input bg-card font-heading font-semibold tracking-[-0.02em] shadow-sm">
                            <Cloud className="size-5 text-primary" />
                            Your Worker
                        </div>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">
                            {Object.entries(BEHIND).map(([id, service]) => (
                                <Node key={`${story}-${id}`} {...service} turn={turn(id as Service)} line="above" />
                            ))}
                        </div>
                    </div>
                    <ol key={story} aria-live="polite" className="flex min-h-44 flex-col justify-center">
                        {steps.map(([service, does], index) => (
                            <li
                                key={service}
                                className="flex animate-in items-baseline gap-3.5 border-t border-input py-2.5 text-sm duration-slow ease-theme fill-mode-both fade-in slide-in-from-left-3 first:border-t-0"
                                style={{ animationDelay: `${index * 160}ms` }}
                            >
                                <span className="w-3 shrink-0 font-medium tabular-nums text-primary">{index + 1}</span>
                                <span>
                                    <span className="font-medium">{{ ...DOOR, ...BEHIND }[service].name}</span>{' '}
                                    <span className="text-muted-foreground">{does}</span>
                                </span>
                            </li>
                        ))}
                    </ol>
                </div>
            </Stage>

            <div>
                {GROUPS.map((group) => (
                    <DirectoryGroup key={group.id} id={group.id} label={group.label}>
                        {group.demos.flatMap(demo).map(({ to, icon, label, description }) => (
                            <DirectoryRow
                                key={to}
                                to={to}
                                icon={icon}
                                label={label}
                                description={description}
                                mark={DEMO_ACCOUNT_GATES[to] ? <FreeAccountBadge /> : undefined}
                            />
                        ))}
                    </DirectoryGroup>
                ))}
            </div>

            <Facts
                items={[
                    {
                        title: 'Runs on your machine',
                        text: 'D1, KV, R2, images, queues, limits and realtime work locally, with no account.',
                    },
                    {
                        title: 'Needs something from you',
                        text: 'Screenshots and PDFs use the Chrome you have installed. AI needs a provider’s key.',
                    },
                    {
                        title: 'Only on Cloudflare',
                        text: 'Hyperdrive keeps its connections there, so its page is a drawing. Everything is bound in wrangler.jsonc.',
                    },
                ]}
            />
        </div>
    );
}

/** One service on the map. It lights up when its turn comes, with the number of the turn. */
function Node({
    name,
    icon: Icon,
    turn,
    line,
}: {
    name: string;
    icon: LucideIcon;
    /** Its place in the story, or -1 when the request passes it by. */
    turn: number;
    line: 'above' | 'below';
}) {
    const on = turn >= 0;
    const wire = (
        <span className={cn('mx-auto h-6 w-px transition duration-slow ease-theme', on ? 'bg-primary' : 'bg-border')} />
    );
    return (
        <div className="flex min-w-0 flex-col">
            {line === 'above' && wire}
            <div
                className={cn(
                    'relative flex h-20 flex-col items-center justify-center gap-1.5 rounded-lg border bg-card px-1 text-center text-xs leading-tight',
                    on
                        ? 'animate-in border-primary font-medium text-foreground shadow-md duration-slow ease-theme fill-mode-both fade-in zoom-in-95'
                        : 'text-muted-foreground',
                )}
                style={on ? { animationDelay: `${turn * 160}ms` } : undefined}
            >
                <Icon className={cn('size-5', on ? 'text-primary' : 'text-faint-foreground')} />
                {name}
                {on && (
                    <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-primary text-[0.6875rem] font-semibold tabular-nums text-primary-foreground">
                        {turn + 1}
                    </span>
                )}
            </div>
            {line === 'below' && wire}
        </div>
    );
}
