import { CountBadge, Tabs, TabsContent, TabsList, TabsTrigger } from '@ottabase/ui';

const LINES: Record<string, string> = {
    open: 'Marie, Auguste and Jane are waiting for something.',
    proof: 'One proof is out, with Marie since Monday.',
    done: 'Thirty-one jobs left the shop this month.',
};
const ORDERS = { day: ['Today', 2], week: ['This week', 14], year: ['This year', 406] } as const;

export default function TabsExample() {
    return (
        <div className="grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] gap-12">
            <Tabs defaultValue="open">
                <TabsList aria-label="Orders">
                    <TabsTrigger value="open">
                        Open <CountBadge>3</CountBadge>
                    </TabsTrigger>
                    <TabsTrigger value="proof">
                        Waiting for a proof <CountBadge>1</CountBadge>
                    </TabsTrigger>
                    <TabsTrigger value="done">Done</TabsTrigger>
                    <TabsTrigger value="gone" disabled>
                        Archived
                    </TabsTrigger>
                </TabsList>
                {Object.entries(LINES).map(([value, line]) => (
                    <TabsContent key={value} value={value} className="text-sm text-muted-foreground">
                        {line}
                    </TabsContent>
                ))}
            </Tabs>
            <Tabs defaultValue="week" className="flex flex-wrap items-center justify-between gap-4">
                <TabsList variant="segmented" aria-label="How far back">
                    {Object.entries(ORDERS).map(([value, [label]]) => (
                        <TabsTrigger key={value} value={value}>
                            {label}
                        </TabsTrigger>
                    ))}
                </TabsList>
                {Object.entries(ORDERS).map(([value, [, count]]) => (
                    <TabsContent key={value} value={value} className="mt-0 text-sm tabular-nums">
                        {count} orders
                    </TabsContent>
                ))}
            </Tabs>
        </div>
    );
}
