import {
    Button,
    Field,
    FieldContent,
    FieldDescription,
    FieldLabel,
    Input,
    PageHeader,
    PageSection,
    SaveBar,
    Switch,
    toast,
} from '@ottabase/ui';
import { useState } from 'react';

const SAVED = { name: 'Fernhill Print', reply: 'orders@fernhill.example', holiday: false };

export default function PageSectionExample() {
    const [saved, setSaved] = useState(SAVED);
    const [shop, setShop] = useState({ ...SAVED, name: 'Fernhill Press' });
    const [saving, setSaving] = useState(false);
    const changed = [
        shop.name !== saved.name && 'the name',
        shop.reply !== saved.reply && 'the reply address',
        shop.holiday !== saved.holiday && 'the holiday',
    ].filter(Boolean);

    return (
        <div className="flex w-full flex-col gap-8">
            <PageHeader
                title="Shop settings"
                description="What customers read on their orders and in their mail."
                actions={<Button variant="outline">See the shop</Button>}
            />
            <PageSection split title="Name" description="On every packing slip and proof.">
                <Field>
                    <FieldLabel htmlFor="ps-name">Shop name</FieldLabel>
                    <Input
                        id="ps-name"
                        value={shop.name}
                        onChange={(event) => setShop({ ...shop, name: event.target.value })}
                    />
                </Field>
            </PageSection>
            <PageSection split title="Mail" description="Where an answer to an order goes.">
                <div className="flex flex-col gap-5">
                    <Field>
                        <FieldLabel htmlFor="ps-reply">Reply address</FieldLabel>
                        <Input
                            id="ps-reply"
                            type="email"
                            value={shop.reply}
                            onChange={(event) => setShop({ ...shop, reply: event.target.value })}
                        />
                    </Field>
                    <Field orientation="horizontal">
                        <FieldContent>
                            <FieldLabel htmlFor="ps-holiday">On holiday</FieldLabel>
                            <FieldDescription>Answers for you until you are back.</FieldDescription>
                        </FieldContent>
                        <Switch
                            id="ps-holiday"
                            checked={shop.holiday}
                            onCheckedChange={(holiday) => setShop({ ...shop, holiday })}
                        />
                    </Field>
                </div>
            </PageSection>
            <SaveBar
                show={changed.length > 0}
                saving={saving}
                onDiscard={() => setShop(saved)}
                onSave={() => {
                    setSaving(true);
                    setTimeout(() => {
                        setSaving(false);
                        setSaved(shop);
                        toast.success('Saved');
                    }, 900);
                }}
            >
                You changed {changed.join(' and ')}.
            </SaveBar>
        </div>
    );
}
