import { MediaLibraryBrowser } from '@/components/media-library/MediaLibraryBrowser';
import { useSession } from '@/lib/auth';

export function UserMediaLibraryPage() {
    const { user } = useSession();

    return (
        <MediaLibraryBrowser
            title="Your files"
            description="Everything you have uploaded, here or while writing."
            emptyTitle="You have not uploaded anything yet"
            emptyDescription="Choose a file, or drop one anywhere on this page."
            searchLabel="Search your files"
            defaultWhere={user?.id ? { userId: user.id } : undefined}
        />
    );
}
