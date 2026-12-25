import { Badge, CountBadge, EnvName, LiveDot, PremiumMark, Tag } from '@ottabase/ui';
import { Star } from 'lucide-react';
import type { ReactNode } from 'react';

const MARKS: { mark: ReactNode; name: string; use: string }[] = [
    { mark: <Badge>New</Badge>, name: 'Badge', use: 'A flag worth noticing. The brand’s own colour, so not often.' },
    { mark: <Badge variant="secondary">Wedding</Badge>, name: 'secondary', use: 'A kind of thing.' },
    {
        mark: (
            <Badge variant="outline">
                <Star />
                Regular
            </Badge>
        ),
        name: 'outline',
        use: 'The same, on a busy ground.',
    },
    { mark: <Badge variant="destructive">Overdue</Badge>, name: 'destructive', use: 'It needs someone.' },
    { mark: <CountBadge>12</CountBadge>, name: 'CountBadge', use: 'How many, beside a tab or a place in the rail.' },
    { mark: <CountBadge brand>3</CountBadge>, name: 'brand', use: 'How many are waiting for you.' },
    { mark: <Tag mono>FH-1042</Tag>, name: 'Tag', use: 'A key, a version, a package. Mono when it can be copied.' },
    { mark: <EnvName>FERNHILL_KEY</EnvName>, name: 'EnvName', use: 'The exact name of a variable.' },
    {
        mark: (
            <span className="flex items-center gap-3">
                <LiveDot />
                <LiveDot tone="amber" />
                <LiveDot tone="red" />
            </span>
        ),
        name: 'LiveDot',
        use: 'Something is answering, right now.',
    },
    { mark: <PremiumMark>Pro</PremiumMark>, name: 'PremiumMark', use: 'It comes with a paid package.' },
];

export default function BadgeExample() {
    return (
        <dl className="-my-3 grid w-full gap-x-10 sm:grid-cols-2">
            {MARKS.map(({ mark, name, use }) => (
                <div
                    key={name}
                    className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-baseline gap-3 border-b py-3 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0"
                >
                    <dt className="flex">{mark}</dt>
                    <dd className="text-[0.8125rem] leading-snug text-muted-foreground">
                        <span className="block font-mono text-foreground">{name}</span>
                        {use}
                    </dd>
                </div>
            ))}
        </dl>
    );
}
