/**
 * ShareButton — single share icon that opens a dropdown with sharing options.
 *
 * Renders: Copy link, X/Twitter, Facebook, LinkedIn, Email.
 * Where the browser can hand a page to another app, "Share with an app" comes first.
 */
import {
    Button,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    useClipboard,
} from '@ottabase/ui';
import { Check, Link2, Mail, Share, Share2 } from 'lucide-react';
import { useCallback } from 'react';

export interface ShareButtonProps {
    /** Full URL to share */
    url: string;
    /** Post title */
    title: string;
    /** Optional description for email/native share */
    description?: string;
}

const SOCIAL_LINKS = [
    {
        label: 'X',
        href: (url: string, title: string) =>
            `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
    },
    {
        label: 'Facebook',
        href: (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    },
    {
        label: 'LinkedIn',
        href: (url: string, title: string) =>
            `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`,
    },
] as const;

export function ShareButton({ url, title, description }: ShareButtonProps) {
    // A denied or missing clipboard is silent: the item just stays "Copy link"
    const { copy, copied } = useClipboard({ timeout: 2000 });
    const supportsNativeShare = typeof navigator !== 'undefined' && !!navigator.share;

    const handleNativeShare = useCallback(() => {
        navigator.share({ url, title, text: description || title }).catch(() => {
            // User cancelled — not an error
        });
    }, [url, title, description]);

    const handleEmail = useCallback(() => {
        const subject = encodeURIComponent(title);
        const body = encodeURIComponent(`${description || title}\n\n${url}`);
        window.open(`mailto:?subject=${subject}&body=${body}`, '_self');
    }, [url, title, description]);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 text-muted-foreground"
                    aria-label="Share this post"
                >
                    <Share2 className="draw-line" />
                    Share
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
                {supportsNativeShare && (
                    <>
                        <DropdownMenuItem onClick={handleNativeShare}>
                            <Share />
                            Share with an app
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                    </>
                )}

                {/* The menu stays open for this one: closing it would hide the answer */}
                <DropdownMenuItem
                    onSelect={(event) => {
                        event.preventDefault();
                        void copy(url);
                    }}
                >
                    {copied ? <Check className="draw-in text-success-text" /> : <Link2 />}
                    <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                {SOCIAL_LINKS.map(({ label, href }) => (
                    <DropdownMenuItem key={label} asChild>
                        <a href={href(url, title)} target="_blank" rel="noopener noreferrer">
                            {label}
                        </a>
                    </DropdownMenuItem>
                ))}

                <DropdownMenuItem onClick={handleEmail}>
                    <Mail />
                    Email
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
