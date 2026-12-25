import { CF_PDF_BASE_PATH, type CfPdfRequest } from '@ottabase/cf-pdf';
import { CfPdfDemoPage } from '@ottabase/cf-pdf/react';
import { useApiMutation } from '@ottabase/ottaorm/client';
import { SEOHead } from '@/components/SEOHead';
import { DemoAccountButton, DemoAccountNote, useDemoGate } from '../DemoAccountGate';

/** Host adapter: the package owns the UI; Ottabase owns authenticated transport. */
export function CloudflarePdfPackageDemoPage() {
    const locked = useDemoGate() !== null;
    const pdfExport = useApiMutation<Blob, CfPdfRequest>({
        endpoint: CF_PDF_BASE_PATH,
        requestOptions: {
            headers: { Accept: 'application/pdf' },
            responseType: 'blob',
            timeout: 60_000,
        },
        // The page says it beside its button
        mutationOptions: { meta: { errorPresentation: 'inline' } },
    });

    return (
        <div className="flex flex-col gap-12">
            <SEOHead title="PDF playground" description="Change an invoice on the screen and print it on Cloudflare." />
            <CfPdfDemoPage
                requestPdf={async (request) => {
                    if (locked) throw new Error('Printing needs a free account. Nothing was sent.');
                    return pdfExport.mutateAsync(request);
                }}
                brandName="Ottabase"
            />
            <DemoAccountNote>
                <DemoAccountButton size="sm" variant="outline">
                    Create a free account
                </DemoAccountButton>
            </DemoAccountNote>
        </div>
    );
}
