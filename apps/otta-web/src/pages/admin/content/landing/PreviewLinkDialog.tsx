// "Share preview": a private link to a draft on the live site, for teammates or a client to see
// before it is published. Anyone with the link can view the draft until the link is reset.

import { getErrorMessage } from '@/lib/api';
import type { SiteSettings } from '@ottabase/ottalanding';
import {
    Alert,
    AlertDescription,
    Button,
    CopyButton,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Field,
    FieldLabel,
    Input,
} from '@ottabase/ui';
import { useMutation } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { landingApi, publicUrl } from './landingApi';

export function PreviewLinkDialog({ site, pageId, path }: { site: SiteSettings; pageId: string; path: string }) {
    const [open, setOpen] = useState(false);
    const base = publicUrl(site, path);
    const token = useMutation({
        mutationFn: (reset: boolean) => landingApi.previewToken(pageId, reset),
        onSuccess: (_data, reset) => reset && toast.success('New link made. The old one stopped working.'),
        onError: (err) => toast.error(getErrorMessage(err)),
    });
    const link = base && token.data ? `${base}?preview=${token.data.token}` : undefined;

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <Button
                type="button"
                variant="outline"
                onClick={() => {
                    setOpen(true);
                    if (base && !token.data) token.mutate(false);
                }}
            >
                <Link2 className="draw-line" aria-hidden />
                Share preview
            </Button>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Share a preview</DialogTitle>
                    <DialogDescription>
                        Whoever has the link sees the draft as you last saved it, on the live site, marked as a preview.
                        Search engines are kept out.
                    </DialogDescription>
                </DialogHeader>
                {base ? (
                    <Field className="gap-2">
                        <FieldLabel htmlFor="preview-link">Preview link</FieldLabel>
                        <div className="flex gap-2">
                            <Input
                                id="preview-link"
                                className="font-mono text-xs"
                                readOnly
                                value={link ?? 'Making the link…'}
                                onFocus={(e) => e.currentTarget.select()}
                            />
                            <CopyButton
                                value={link ?? ''}
                                label="preview link"
                                notify
                                disabled={!link}
                                variant="default"
                                size="icon"
                            />
                        </div>
                    </Field>
                ) : (
                    <Alert variant="info">
                        <AlertDescription>
                            The link needs an address to point at. Add the <strong>Public URL</strong> in the site
                            settings first.
                        </AlertDescription>
                    </Alert>
                )}
                <DialogFooter className="gap-2 sm:justify-between">
                    {base && (
                        <Button
                            type="button"
                            variant="ghost"
                            disabled={token.isPending}
                            onClick={() => token.mutate(true)}
                        >
                            Reset link
                        </Button>
                    )}
                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                        Done
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
