import {
    Button,
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
    Field,
    FieldLabel,
    Input,
} from '@ottabase/ui';

export default function DialogExample() {
    return (
        <Dialog>
            <DialogTrigger asChild>
                <Button variant="outline">Rename the order</Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Rename the order</DialogTitle>
                    <DialogDescription>Marie sees the new name on her proof.</DialogDescription>
                </DialogHeader>
                <Field>
                    <FieldLabel htmlFor="di-name">Name</FieldLabel>
                    <Input id="di-name" defaultValue="Wedding invitations" />
                </Field>
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="ghost">Cancel</Button>
                    </DialogClose>
                    <DialogClose asChild>
                        <Button>Rename</Button>
                    </DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
