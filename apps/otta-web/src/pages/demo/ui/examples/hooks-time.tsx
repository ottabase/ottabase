import {
    Button,
    getStorageValue,
    Input,
    setStorageValue,
    useDebouncedCallback,
    useDebouncedValue,
    useLatest,
    useLocalStorage,
} from '@ottabase/ui';
import { useEffect, useState } from 'react';

const KEY = 'ottabase.demo.paper';

export default function TimeExample() {
    const [typed, setTyped] = useState('cotton');
    const settled = useDebouncedValue(typed, 400);
    const [searches, setSearches] = useState(0);
    const search = useDebouncedCallback(() => setSearches((count) => count + 1), 400);
    const [paper, setPaper] = useLocalStorage(KEY, 'cotton');

    // A timer that is set up once and still reads the newest text
    const newest = useLatest(typed);
    const [seen, setSeen] = useState(typed);
    useEffect(() => {
        const timer = setInterval(() => setSeen(newest.current), 2000);
        return () => clearInterval(timer);
    }, [newest]);

    return (
        <dl className="w-full max-w-2xl divide-y text-sm [&>div]:grid [&>div]:min-h-14 [&>div]:items-center [&>div]:gap-3 [&>div]:py-3.5 sm:[&>div]:py-2 sm:[&>div]:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
                <dt className="font-mono text-[0.8125rem]">useDebouncedValue</dt>
                <dd className="flex items-center gap-3">
                    <Input
                        aria-label="Search papers"
                        value={typed}
                        onChange={(event) => {
                            setTyped(event.target.value);
                            search();
                        }}
                        className="max-w-36 sm:max-w-52"
                    />
                    <span className="truncate text-muted-foreground">
                        {settled === typed ? `looks for “${settled}”` : 'waiting'}
                    </span>
                </dd>
            </div>
            <div>
                <dt className="font-mono text-[0.8125rem]">useDebouncedCallback</dt>
                <dd className="tabular-nums text-muted-foreground">ran {searches} times, once per pause</dd>
            </div>
            <div>
                <dt className="font-mono text-[0.8125rem]">useLatest</dt>
                <dd className="truncate text-muted-foreground">a two-second timer last read “{seen}”</dd>
            </div>
            <div>
                <dt className="font-mono text-[0.8125rem]">useLocalStorage</dt>
                <dd className="flex flex-wrap items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPaper(paper === 'cotton' ? 'board' : 'cotton')}
                    >
                        Remember {paper === 'cotton' ? 'board' : 'cotton'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setStorageValue(KEY, undefined)}>
                        Forget
                    </Button>
                    <span className="text-muted-foreground">stored: {getStorageValue(KEY, 'nothing')}</span>
                </dd>
            </div>
        </dl>
    );
}
