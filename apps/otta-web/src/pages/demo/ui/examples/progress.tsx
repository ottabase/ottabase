import { Button, Progress, RollingNumber, Spinner } from '@ottabase/ui';
import { useEffect, useState } from 'react';

export default function ProgressExample() {
    const [sheets, setSheets] = useState(72);
    const [running, setRunning] = useState(false);
    const done = sheets >= 120;

    useEffect(() => {
        if (!running) return;
        const timer = setInterval(() => setSheets((count) => Math.min(120, count + 3)), 160);
        return () => clearInterval(timer);
    }, [running]);
    useEffect(() => {
        if (done) setRunning(false);
    }, [done]);

    return (
        <div className="flex w-full max-w-md flex-col gap-9">
            <div className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium">{done ? 'All printed' : 'Printing the invitations'}</span>
                    <span className="tabular-nums text-muted-foreground">
                        <RollingNumber value={sheets} /> of 120
                    </span>
                </div>
                <Progress value={(sheets / 120) * 100} aria-label="Printing the invitations" />
                <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => (done ? setSheets(0) : setRunning(!running))}
                >
                    {done ? 'Start over' : running ? 'Pause' : 'Run the press'}
                </Button>
            </div>
            <div className="flex flex-col gap-3">
                <span className="text-sm font-medium">Looking for the file</span>
                <Progress value={null} aria-label="Looking for the file" />
            </div>
            <div className="flex items-center gap-6 text-muted-foreground">
                <Spinner />
                <Spinner className="size-6 text-primary" />
                <Spinner className="size-9 text-foreground" />
                <span className="text-sm">The one spinner, at any size</span>
            </div>
        </div>
    );
}
