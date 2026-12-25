import { JsonEditor, type JsonValue } from '@ottabase/ui/json-editor';
import { useState } from 'react';

const ORDER: JsonValue = {
    id: 'FH-1042',
    rush: true,
    copies: 120,
    inks: ['oxide', 'lamp black'],
    customer: { name: 'Marie Curie', phone: null },
};

export default function JsonEditorExample() {
    const [order, setOrder] = useState<JsonValue>(ORDER);
    return <JsonEditor value={order} onChange={setOrder} rootLabel="order" className="w-full" />;
}
