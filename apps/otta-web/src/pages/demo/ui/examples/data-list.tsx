import { CopyButton, DataList, DataListItem, DataListLabel, DataListValue, Status } from '@ottabase/ui';

export default function DataListExample() {
    return (
        <div className="grid w-full max-w-2xl gap-10 sm:grid-cols-2">
            <DataList className="gap-x-8 gap-y-3">
                <DataListItem>
                    <DataListLabel>Order</DataListLabel>
                    <DataListValue className="-my-1 flex items-center gap-1 font-mono text-[0.8125rem]">
                        FH-1042
                        <CopyButton value="FH-1042" label="order number" />
                    </DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>State</DataListLabel>
                    <DataListValue>
                        <Status domain="job" value="running" label="On the press" />
                    </DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Paper</DataListLabel>
                    <DataListValue>
                        Cotton white, 600 gsm, from Hartwell Mill, cut to A5 with a deckle edge
                    </DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Price</DataListLabel>
                    <DataListValue className="tabular-nums">$454.00</DataListValue>
                </DataListItem>
            </DataList>

            <DataList orientation="vertical" className="grid-cols-2 content-start">
                {[
                    ['Placed', '14 December'],
                    ['Due', '8 January'],
                    ['Delivery', 'By courier'],
                    ['Packed by', 'Johannes Gutenberg'],
                ].map(([label, value]) => (
                    <DataListItem key={label}>
                        <DataListLabel>{label}</DataListLabel>
                        <DataListValue>{value}</DataListValue>
                    </DataListItem>
                ))}
            </DataList>
        </div>
    );
}
