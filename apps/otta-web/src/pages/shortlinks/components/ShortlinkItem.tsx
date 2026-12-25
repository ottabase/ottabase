import { APP_ID } from '@/ottabase/config';
import {
    Button,
    cn,
    CopyButton,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    StatusChip,
    Tag,
} from '@ottabase/ui';
import { formatShortDate } from '@ottabase/utils/timezone';
import { Copy, ExternalLink, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { expiryState, splitAddress, withoutScheme, type ShortlinkRow } from '../links';

const copy = async (text: string, what: string) => {
    try {
        await navigator.clipboard.writeText(text);
        toast.success(`Copied the ${what}`);
    } catch {
        toast.error('The browser did not allow the copy');
    }
};

/** What is unusual about a link. An ordinary one says nothing. */
function Notes({ link }: { link: ShortlinkRow }) {
    const state = expiryState(link.expiryDate);
    const on = link.expiryDate ? formatShortDate(link.expiryDate) : null;
    const other = link.appId && link.appId !== APP_ID;
    if (state === 'never' && !link.interstitialEnabled && link.type === 'redirect' && !other) return null;
    return (
        <div className="flex flex-wrap items-center gap-1.5">
            {state === 'expired' && <StatusChip tone="red">Stopped {on}</StatusChip>}
            {state === 'soon' && <StatusChip tone="amber">Stops {on}</StatusChip>}
            {state === 'later' && <Tag>Until {on}</Tag>}
            {link.interstitialEnabled && <Tag>Waits {link.interstitialSeconds ?? 10} s</Tag>}
            {link.type !== 'redirect' && <Tag className="capitalize">{link.type}</Tag>}
            {other && <Tag mono>{link.appId}</Tag>}
        </div>
    );
}

/** One link: its short address, where it goes, and what it has been doing. */
export function ShortlinkItem({
    link,
    url,
    fresh,
    onEdit,
    onDelete,
    clicks,
}: {
    link: ShortlinkRow;
    url: string;
    /** Just made: a line is drawn under it once. */
    fresh?: boolean;
    onEdit: () => void;
    onDelete: () => void;
    /** Null when clicks cannot be read here. */
    clicks: ReactNode;
}) {
    const [host, rest] = splitAddress(link.fullUrl);
    const short = withoutScheme(url);
    const base = short.slice(0, short.length - link.shortCode.length);
    const stopped = expiryState(link.expiryDate) === 'expired';

    return (
        <li className="relative flex flex-col transition-colors duration-fast ease-theme hover:bg-background">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 py-3 pl-5 pr-3 md:grid-cols-[minmax(0,1fr)_minmax(0,auto)_auto]">
                <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex min-w-0 items-center gap-1">
                        <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={url}
                            className={cn('link-line min-w-0 truncate font-mono text-sm', stopped && 'line-through')}
                        >
                            <span className="text-muted-foreground max-sm:hidden">{base}</span>
                            <span className="text-muted-foreground sm:hidden">/</span>
                            <span className="font-medium text-foreground">{link.shortCode}</span>
                        </a>
                        <CopyButton value={url} label={`the link ${short}`} className="shrink-0" />
                    </div>
                    <a
                        href={link.fullUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={link.fullUrl}
                        className="block max-w-full truncate text-sm text-muted-foreground transition-colors duration-fast ease-theme hover:text-foreground"
                    >
                        <span className="sr-only">Goes to </span>
                        <span className="text-subtle-foreground">{host}</span>
                        {rest}
                    </a>
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 max-md:order-last max-md:col-span-2 max-md:justify-between md:justify-end empty:hidden">
                    <Notes link={link} />
                    {clicks && <div className="ml-auto">{clicks}</div>}
                </div>
                <div className="flex items-center max-md:col-start-2 max-md:row-start-1 md:col-start-3">
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit /${link.shortCode}`}
                        aria-haspopup="dialog"
                        onClick={onEdit}
                    >
                        <Pencil className="draw-line" />
                    </Button>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`More for /${link.shortCode}`}>
                                <MoreHorizontal />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                                <a href={url} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink />
                                    Open the link
                                </a>
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => void copy(link.shortCode, 'ending')}>
                                <Copy />
                                Copy the ending
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => void copy(link.fullUrl, 'destination')}>
                                <Copy />
                                Copy the destination
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                                <Trash2 />
                                Delete
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
            {fresh && (
                <span
                    aria-hidden="true"
                    className="absolute -bottom-px left-0 h-0.5 w-full origin-left bg-primary transition-transform duration-slow ease-theme starting:scale-x-0"
                />
            )}
        </li>
    );
}
