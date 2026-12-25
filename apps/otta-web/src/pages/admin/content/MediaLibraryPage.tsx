import { MediaLibraryBrowser } from '@/components/media-library/MediaLibraryBrowser';

export function AdminMediaLibraryPage() {
    return (
        <MediaLibraryBrowser
            title="Media library"
            description="Every file the app can show, with the words that travel with it."
            emptyTitle="No files yet"
            emptyDescription="Upload the first ones, or drop them anywhere on this page."
        />
    );
}
