import { DiffView, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@ottabase/ui';
import { useState } from 'react';

const BEFORE = 'Marie and Pierre\nask you to join them\non the twenty-sixth of July';
const AFTER = 'Marie and Pierre\nask you to cycle with them\non the twenty-sixth of July\nuntil the lamps give out';

export default function DiffViewExample() {
    const [text, setText] = useState(AFTER);
    return (
        <Tabs defaultValue="lines" className="w-full max-w-2xl">
            <TabsList>
                <TabsTrigger value="lines">By line</TabsTrigger>
                <TabsTrigger value="fields">By field</TabsTrigger>
                <TabsTrigger value="words">By word</TabsTrigger>
            </TabsList>
            <TabsContent value="lines" className="mt-6 grid items-start gap-5 sm:grid-cols-2">
                <Textarea
                    aria-label="The new wording"
                    autosize
                    minRows={5}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    className="font-mono text-xs leading-relaxed"
                />
                <DiffView before={BEFORE} after={text} emptyMessage="The same, word for word" />
            </TabsContent>
            <TabsContent value="fields" className="mt-6">
                <DiffView
                    before={{ paper: 'Cotton white', weight: 300, colours: 2, foil: true }}
                    after={{ paper: 'Cotton white', weight: 600, colours: 2, plate: 'kept for a year' }}
                    showUnchanged
                />
            </TabsContent>
            <TabsContent value="words" className="mt-6">
                <DiffView
                    parts={[
                        { value: 'Please ' },
                        { value: 'reply', removed: true },
                        { value: 'write back', added: true },
                        { value: ' by the first' },
                        { value: ' of January', removed: true },
                        { value: ', so we can count the chairs', added: true },
                        { value: '.' },
                    ]}
                    className="text-lg leading-relaxed"
                />
            </TabsContent>
        </Tabs>
    );
}
