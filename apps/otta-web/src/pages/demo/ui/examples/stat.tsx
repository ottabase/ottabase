import { Button, RollingNumber, Stat, StatGroup, TickLine } from '@ottabase/ui';
import { useState } from 'react';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function StatExample() {
    const [taken, setTaken] = useState(4180);
    const [late, setLate] = useState(false);
    return (
        <div className="flex w-full flex-col gap-6">
            <StatGroup>
                <Stat
                    label="Taken this week"
                    value={`$${taken.toLocaleString('en-US')}`}
                    foot="$620 more than last week"
                />
                <Stat
                    label="Days with a full press"
                    value={4}
                    unit=" of 6"
                    foot={
                        <TickLine
                            label="4 of 6 days: all but Tuesday and Saturday"
                            ticks={DAYS.map((day) => ({
                                id: day,
                                tone: day === 'Tue' || day === 'Sat' ? 'off' : 'good',
                            }))}
                        />
                    }
                />
                <Stat
                    label="Running late"
                    value={2}
                    tone="amber"
                    foot={late ? 'Showing only these' : 'Press to see which'}
                    pressed={late}
                    onClick={() => setLate(!late)}
                />
            </StatGroup>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <Button variant="outline" size="sm" onClick={() => setTaken(taken + 454)}>
                    Take an order
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setTaken(Math.max(0, taken - 454))}>
                    Refund one
                </Button>
                <span className="text-sm text-muted-foreground">
                    <RollingNumber value={Math.round(taken / 454)} className="font-medium text-foreground" /> orders at
                    $454
                </span>
            </div>
        </div>
    );
}
