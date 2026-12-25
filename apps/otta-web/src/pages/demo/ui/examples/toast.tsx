import { Button, toast } from '@ottabase/ui';

export default function ToastExample() {
    return (
        <div className="flex flex-wrap justify-center gap-2.5">
            <Button variant="outline" onClick={() => toast.success('Saved')}>
                It worked
            </Button>
            <Button
                variant="outline"
                onClick={() =>
                    toast.error('The proof was not sent', {
                        description: 'Marie’s address bounced. Check it and try again.',
                    })
                }
            >
                It did not
            </Button>
            <Button
                variant="outline"
                onClick={() =>
                    toast('FH-1036 is archived', {
                        action: { label: 'Undo', onClick: () => toast('It is back on the board') },
                    })
                }
            >
                With a way back
            </Button>
            <Button
                variant="outline"
                onClick={() =>
                    toast.promise(new Promise((done) => setTimeout(done, 2200)), {
                        loading: 'Making the plate',
                        success: 'The plate is ready',
                        error: 'The plate failed',
                    })
                }
            >
                It takes a while
            </Button>
            <Button variant="outline" onClick={() => toast.warning('Forty sheets of cotton left')}>
                Watch out
            </Button>
            <Button variant="outline" onClick={() => toast.info('The press opens at nine')}>
                By the way
            </Button>
        </div>
    );
}
