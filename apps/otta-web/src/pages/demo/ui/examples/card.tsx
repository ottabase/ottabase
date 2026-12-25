import { Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Progress } from '@ottabase/ui';
import { Stamp } from 'lucide-react';

export default function CardExample() {
    return (
        <div className="grid w-full max-w-2xl gap-6 sm:grid-cols-2">
            <Card>
                <CardHeader>
                    <CardTitle>Wedding invitations</CardTitle>
                    <CardDescription>For Marie and Pierre, due Friday</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-2.5 text-sm">
                    <span className="flex justify-between">
                        Printed
                        <span className="tabular-nums text-muted-foreground">72 of 120</span>
                    </span>
                    <Progress value={60} aria-label="Printed" />
                </CardContent>
                <CardFooter className="justify-between">
                    One plate left to make
                    <Button size="sm" variant="outline">
                        Open
                    </Button>
                </CardFooter>
            </Card>

            <a href="#card" className="rounded-lg">
                <Card interactive className="h-full">
                    <CardHeader>
                        <Stamp className="mb-6 size-7 text-primary [stroke-width:1.5]" />
                        <CardTitle>Bring your own plate</CardTitle>
                        <CardDescription>The whole of this card is a link, so the whole of it lifts.</CardDescription>
                    </CardHeader>
                </Card>
            </a>
        </div>
    );
}
