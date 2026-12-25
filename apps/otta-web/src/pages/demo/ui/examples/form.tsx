import { zodResolver } from '@hookform/resolvers/zod';
import {
    Button,
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
    Input,
    toast,
} from '@ottabase/ui';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

const schema = z.object({
    shop: z.string().min(2, 'Two letters at least.'),
    email: z.string().email('That address will not reach anyone.'),
});

export default function FormExample() {
    const form = useForm<z.infer<typeof schema>>({
        resolver: zodResolver(schema),
        defaultValues: { shop: 'Fernhill', email: 'orders@fernhill' },
        mode: 'onChange',
    });
    return (
        <Form {...form}>
            <form
                onSubmit={form.handleSubmit(({ email }) => toast.success(`A proof is on its way to ${email}`))}
                className="flex w-full max-w-sm flex-col gap-6"
                noValidate
            >
                <FormField
                    control={form.control}
                    name="shop"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Shop</FormLabel>
                            <FormControl>
                                <Input {...field} />
                            </FormControl>
                            <FormDescription>Printed on every packing slip.</FormDescription>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Send the proof to</FormLabel>
                            <FormControl>
                                <Input type="email" {...field} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <Button type="submit" className="self-start">
                    Send the proof
                </Button>
            </form>
        </Form>
    );
}
