import {
    Avatar,
    AvatarFallback,
    Button,
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemFooter,
    ItemGroup,
    ItemHeader,
    ItemMedia,
    ItemSeparator,
    ItemTitle,
    StatusChip,
} from '@ottabase/ui';
import { ChevronRight, FileText, Truck } from 'lucide-react';

export default function ItemExample() {
    return (
        <div className="grid w-full max-w-3xl items-start gap-6 lg:grid-cols-2">
            <ItemGroup className="overflow-hidden rounded-xl border bg-card shadow-xs">
                <Item asChild className="rounded-none">
                    <a href="#item">
                        <ItemMedia variant="icon">
                            <Truck />
                        </ItemMedia>
                        <ItemContent>
                            <ItemTitle>Delivery</ItemTitle>
                            <ItemDescription>By courier, tomorrow before noon</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRight className="size-4 text-faint-foreground" />
                        </ItemActions>
                    </a>
                </Item>
                <ItemSeparator />
                <Item asChild className="rounded-none">
                    <a href="#item">
                        <ItemMedia variant="icon">
                            <FileText />
                        </ItemMedia>
                        <ItemContent>
                            <ItemTitle>Packing slip</ItemTitle>
                            <ItemDescription>Two pages, in English and Dutch</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRight className="size-4 text-faint-foreground" />
                        </ItemActions>
                    </a>
                </Item>
                <ItemSeparator />
                <Item className="rounded-none">
                    <ItemMedia>
                        <Avatar className="size-9">
                            <AvatarFallback>JA</AvatarFallback>
                        </Avatar>
                    </ItemMedia>
                    <ItemContent>
                        <ItemTitle>Jane Austen</ItemTitle>
                        <ItemDescription>Asked for a darker green on the bookplates</ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Button variant="outline" size="sm">
                            Reply
                        </Button>
                    </ItemActions>
                </Item>
            </ItemGroup>

            <Item variant="outline" className="bg-card shadow-xs">
                <ItemHeader>
                    <StatusChip tone="amber">Proof sent</StatusChip>
                    <span className="text-xs tabular-nums text-muted-foreground">Due Fri 8 Jan</span>
                </ItemHeader>
                <ItemContent>
                    <ItemTitle>Wedding invitations</ItemTitle>
                    <ItemDescription>120 on cotton, two colours, with a new plate for the monogram</ItemDescription>
                </ItemContent>
                <ItemFooter className="border-t pt-3 text-xs text-muted-foreground">
                    <span>FH-1042</span>
                    <span className="tabular-nums">$454</span>
                </ItemFooter>
            </Item>
        </div>
    );
}
