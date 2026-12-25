import { Timeline, TimelineDescription, TimelineHeader, TimelineItem, TimelineTime, TimelineTitle } from '@ottabase/ui';
import { CircleCheck, TriangleAlert } from 'lucide-react';

export default function TimelineExample() {
    return (
        <Timeline aria-label="FH-1042" className="w-full max-w-lg">
            <TimelineItem icon={CircleCheck}>
                <TimelineHeader>
                    <TimelineTitle>Marie approved the proof</TimelineTitle>
                    <TimelineTime dateTime="2026-12-24T09:41:00Z">Today, 09:41</TimelineTime>
                </TimelineHeader>
            </TimelineItem>
            <TimelineItem tone="amber" icon={TriangleAlert}>
                <TimelineHeader>
                    <TimelineTitle>The plate was made again</TimelineTitle>
                    <TimelineTime dateTime="2026-12-23T16:20:00Z">Yesterday, 16:20</TimelineTime>
                </TimelineHeader>
                <TimelineDescription>The monogram sat two millimetres low on the first one.</TimelineDescription>
            </TimelineItem>
            <TimelineItem>
                <TimelineHeader>
                    <TimelineTitle>Proof sent</TimelineTitle>
                    <TimelineTime dateTime="2026-12-21T11:02:00Z">Mon 21 Dec</TimelineTime>
                </TimelineHeader>
            </TimelineItem>
            <TimelineItem>
                <TimelineHeader>
                    <TimelineTitle>Order placed</TimelineTitle>
                    <TimelineTime dateTime="2026-12-14T08:15:00Z">Mon 14 Dec</TimelineTime>
                </TimelineHeader>
                <TimelineDescription>120 invitations and 120 envelopes, $454.</TimelineDescription>
            </TimelineItem>
        </Timeline>
    );
}
