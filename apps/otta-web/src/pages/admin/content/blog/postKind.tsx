/**
 * How the studio draws a post's kind and its state. The words are the package's (`CONTENT_TYPES`, `POST_STATUSES`).
 */
import type { ContentType, PostStatus } from '@ottabase/ottablog';
import { StatusChip, statusOf, type StatusChipProps } from '@ottabase/ui';
import {
    Camera,
    FileText,
    Megaphone,
    MessageCircle,
    Newspaper,
    ScrollText,
    BookOpen,
    type LucideIcon,
} from 'lucide-react';

const KIND_ICONS: Partial<Record<string, LucideIcon>> = {
    blog: FileText,
    blurb: MessageCircle,
    photo: Camera,
    changelog: ScrollText,
    docs: BookOpen,
    news: Newspaper,
    announcement: Megaphone,
};

export function postKindIcon(type: ContentType | string): LucideIcon {
    return KIND_ICONS[type] ?? FileText;
}

export function PostStatusChip({
    status,
    ...props
}: { status: PostStatus } & Omit<StatusChipProps, 'tone' | 'children'>) {
    return (
        <StatusChip tone={statusOf('post', status).tone} {...props}>
            {statusOf('post', status).label}
        </StatusChip>
    );
}
