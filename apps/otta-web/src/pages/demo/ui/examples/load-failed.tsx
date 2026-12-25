import { LoadFailed } from '@ottabase/ui';
import { useState } from 'react';

export default function LoadFailedExample() {
    const [retrying, setRetrying] = useState(false);
    const retry = () => {
        setRetrying(true);
        setTimeout(() => setRetrying(false), 1200);
    };
    return (
        <LoadFailed
            what="The orders"
            reason="The shop did not answer in time."
            onRetry={retry}
            retrying={retrying}
            className="w-full"
        />
    );
}
