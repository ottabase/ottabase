import { Avatar, AvatarFallback, Button, Indicator } from '@ottabase/ui';
import { Bell, Inbox } from 'lucide-react';
import { useState } from 'react';

export default function IndicatorExample() {
    const [unread, setUnread] = useState(3);
    return (
        <div className="flex flex-wrap items-center justify-center gap-10">
            <Indicator count={unread} indicatorLabel={`${unread} unread`}>
                <Button variant="outline" size="icon-lg" aria-label="Read one" onClick={() => setUnread(unread - 1)}>
                    <Bell />
                </Button>
            </Indicator>
            <Indicator count={240} tone="red" indicatorLabel="240 waiting">
                <Button variant="outline" size="icon-lg" aria-label="Inbox">
                    <Inbox />
                </Button>
            </Indicator>
            <Indicator label="New" tone="blue">
                <Button variant="outline">Foil stamping</Button>
            </Indicator>
            <Indicator tone="green" processing position="bottom-end" offset={5} indicatorLabel="online">
                <Avatar className="size-11">
                    <AvatarFallback>LN</AvatarFallback>
                </Avatar>
            </Indicator>
            <Indicator tone="smoke" position="bottom-end" offset={5} indicatorLabel="away">
                <Avatar className="size-11">
                    <AvatarFallback>TI</AvatarFallback>
                </Avatar>
            </Indicator>
        </div>
    );
}
