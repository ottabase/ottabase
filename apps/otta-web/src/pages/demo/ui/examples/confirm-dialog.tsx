import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
    Button,
    ConfirmDialog,
    toast,
} from '@ottabase/ui';

export default function ConfirmDialogExample() {
    return (
        <div className="flex flex-wrap justify-center gap-2.5">
            <ConfirmDialog
                tone="destructive"
                trigger={<Button variant="danger">Delete the order</Button>}
                title="Delete FH-1042"
                description="Marie gets an email, and the plate is melted down. This cannot be undone."
                primaryActionText="Delete the order"
                onConfirm={() => toast('FH-1042 is deleted')}
            />
            <ConfirmDialog tone="unsaved-changes" trigger={<Button variant="outline">Leave without saving</Button>} />
            <ConfirmDialog
                trigger={<Button variant="outline">Print all 120</Button>}
                title="Print all 120"
                description="It takes about forty minutes and the press cannot be stopped halfway."
                primaryActionText="Print them"
            />
            {/* The parts, for a question that needs a layout of its own */}
            <AlertDialog>
                <AlertDialogTrigger asChild>
                    <Button variant="ghost">From its parts</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>The press is still warm</AlertDialogTitle>
                        <AlertDialogDescription>Wait two minutes before you open it.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Go back</AlertDialogCancel>
                        <AlertDialogAction>Open it anyway</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
