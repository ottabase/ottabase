import { toMediaViewerItem, type MediaKind, type MediaLibraryItemLike } from '@ottabase/medialibrary';
import { MediaLightboxProvider, MediaPreview, useMediaLightboxRegistration } from '@ottabase/medialibrary/react';
import { cn, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

/**
 * "Quiet forms": five architecture photographs and one clip on light and shadow, all free to use
 * (Unsplash and Pexels licenses), credited in each caption. `url` is the 1600px JPEG the lightbox
 * opens; `width`, `height` and `fileSize` describe that file exactly, as an upload record would.
 */
function unsplashPhoto(
    photoId: string,
    item: Pick<
        MediaLibraryItemLike,
        'id' | 'originalName' | 'title' | 'altText' | 'caption' | 'fileSize' | 'height'
    > & {
        publishedAt: string;
    },
): MediaLibraryItemLike {
    const src = (width: number) => `https://images.unsplash.com/${photoId}?w=${width}&q=80&fm=jpg`;
    const { publishedAt, ...rest } = item;
    return {
        ...rest,
        purpose: 'media',
        audience: 'public',
        storageKey: `demo/quiet-forms/${item.originalName}`,
        url: src(1600),
        previewUrl: src(1200),
        thumbnailUrl: src(400),
        mimeType: 'image/jpeg',
        mediaKind: 'image',
        status: 'ready',
        width: 1600,
        createdAt: publishedAt,
    };
}

const DEMO_MEDIA_ITEMS: MediaLibraryItemLike[] = [
    unsplashPhoto('photo-1496865534669-25ec2a3a0fd3', {
        id: 'still-water-puebla',
        originalName: 'still-water-puebla.jpg',
        title: 'Still water, Puebla',
        altText: 'A woman in black crossing a shallow pool in front of a tall cream wall',
        caption: 'Museo Internacional Barroco, Puebla, Mexico. Photo by Leo Manjarrez on Unsplash.',
        fileSize: 309_408,
        height: 2400,
        publishedAt: '2017-06-07T20:01:32Z',
    }),
    unsplashPhoto('photo-1763046289892-857b83dc070f', {
        id: 'casa-branca-stair',
        originalName: 'casa-branca-stair.jpg',
        title: 'Casa Branca stair',
        altText: 'A white concrete stair beside an arched doorway, half in hard afternoon shadow',
        caption: 'Casa Branca, São José do Rio Preto, Brazil. Photo by Eduardo Gorghetto on Unsplash.',
        fileSize: 128_280,
        height: 2400,
        publishedAt: '2025-11-13T15:06:02Z',
    }),
    unsplashPhoto('photo-1765776035390-e9f3d5080cb3', {
        id: 'zayed-museum-curve',
        originalName: 'zayed-museum-curve.jpg',
        title: 'The curve, Zayed National Museum',
        altText: 'Sweeping sand-coloured walls curving up towards an opening of sky',
        caption: 'Zayed National Museum, Abu Dhabi. Photo by Miguel Joya on Unsplash.',
        fileSize: 282_207,
        height: 2400,
        publishedAt: '2025-12-15T05:24:16Z',
    }),
    {
        id: 'light-across-a-wall',
        purpose: 'media',
        audience: 'public',
        storageKey: 'demo/quiet-forms/light-across-a-wall.mp4',
        url: 'https://videos.pexels.com/video-files/6963729/6963729-hd_1280_720_50fps.mp4',
        previewUrl: 'https://videos.pexels.com/video-files/6963729/6963729-hd_1280_720_50fps.mp4',
        thumbnailUrl:
            'https://images.pexels.com/videos/6963729/ceramic-cup-ceramic-vase-interior-decor-interior-decoration-6963729.jpeg?auto=compress&cs=tinysrgb&w=600',
        mimeType: 'video/mp4',
        mediaKind: 'video',
        status: 'ready',
        originalName: 'light-across-a-wall.mp4',
        title: 'Light across a wall',
        altText: 'Window light sliding across a white wall above a vase and a stack of books',
        caption: 'Video by Cup of Couple on Pexels.',
        fileSize: 3_435_140,
        width: 1280,
        height: 720,
    },
    unsplashPhoto('photo-1602128110234-2d11c0aaadfe', {
        id: 'courtyard-lisbon',
        originalName: 'courtyard-lisbon.jpg',
        title: 'Courtyard, Lisbon',
        altText: 'Two round trees against a curved white wall with a single wooden door',
        caption: 'Lisbon, Portugal. Photo by niklas schoenberger on Unsplash.',
        fileSize: 332_829,
        height: 2133,
        publishedAt: '2020-10-08T03:41:41Z',
    }),
    unsplashPhoto('photo-1785997258233-8feb3adf7340', {
        id: 'afternoon-passage',
        originalName: 'afternoon-passage.jpg',
        title: 'Afternoon passage',
        altText: 'Low sun throwing a sharp diagonal shadow through a passage of pale stone panels',
        caption: 'Park Galitskogo, Krasnodar. Photo by Igor Savelev on Unsplash.',
        fileSize: 753_149,
        height: 2400,
        publishedAt: '2026-08-06T06:50:09Z',
    }),
];

/** The kinds that have no picture of their own, so what stands in for them can be seen. */
function plainFile(originalName: string, title: string, mimeType: string, mediaKind: MediaKind): MediaLibraryItemLike {
    return {
        id: originalName,
        purpose: 'media',
        audience: 'public',
        storageKey: `demo/${originalName}`,
        url: `/demo/${originalName}`,
        mimeType,
        mediaKind,
        status: 'ready',
        originalName,
        title,
        fileSize: 48_200,
    };
}

const PLAIN_FILES = [
    plainFile('house-guide.pdf', 'House guide', 'application/pdf', 'document'),
    plainFile('guest-list.csv', 'Guest list', 'text/csv', 'document'),
    plainFile('rain-on-the-roof.mp3', 'Rain on the roof', 'audio/mpeg', 'audio'),
    plainFile('press-kit.zip', 'Press kit', 'application/zip', 'archive'),
];

/** Where each piece hangs: one large, the film wide beside it, the rest around them. */
const HANGING = ['col-span-2 row-span-2', '', '', 'col-span-2', 'sm:col-span-2', 'sm:col-span-2'];

function Piece({ item, className }: { item: MediaLibraryItemLike; className?: string }) {
    const viewerItem = toMediaViewerItem(item);
    const { open } = useMediaLightboxRegistration(item.id, viewerItem);

    return (
        <button
            type="button"
            onClick={open}
            aria-label={`Open ${item.title}`}
            className={cn(
                'group/piece relative cursor-zoom-in overflow-hidden rounded-lg bg-muted text-left',
                className,
            )}
        >
            <span className="absolute inset-0 transition-transform duration-slow ease-theme group-hover/piece:scale-[1.03] [&_video]:object-[12%_50%]">
                <MediaPreview
                    item={viewerItem}
                    mode="tile"
                    className="!rounded-none"
                    sizes="(min-width: 1024px) 480px, 60vw"
                />
            </span>
            <span className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-end opacity-0 transition-opacity duration-normal ease-theme group-hover/piece:opacity-100 group-focus-visible/piece:opacity-100">
                <span className="max-w-full truncate rounded-md bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-sm">
                    {item.title}
                </span>
            </span>
        </button>
    );
}

export function MediaLibraryDemoPage() {
    const [variant, setVariant] = useState<'immersive' | 'default'>('immersive');
    const [loop, setLoop] = useState(true);
    const code = `<MediaLightboxProvider${variant === 'immersive' ? ' variant="immersive"' : ''}${loop ? '' : ' loop={false}'}>
    {items.map((item) => <Piece key={item.id} item={item} />)}
</MediaLightboxProvider>

function Piece({ item }) {
    const { open } = useMediaLightboxRegistration(item.id, item);
    return (
        <button onClick={open}>
            <MediaPreview item={item} mode="tile" />
        </button>
    );
}`;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Pictures, films, sound and papers, each shown at its best, and a dark room to look at them in one by one." />

            <Stage
                title="Open one, then use the arrow keys"
                description="Click a photograph again to zoom in on it. On a phone, swipe and pinch."
                className="block p-3 sm:p-4"
                bleed
                code={code}
                controls={
                    <>
                        <StageControl label="Viewer">
                            <ToggleGroup
                                type="single"
                                value={variant}
                                onValueChange={(value) => value && setVariant(value as typeof variant)}
                                aria-label="Viewer"
                            >
                                <ToggleGroupItem value="immersive">Dark room</ToggleGroupItem>
                                <ToggleGroupItem value="default">With details</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Go round again at the end" htmlFor="media-loop">
                            <Switch id="media-loop" checked={loop} onCheckedChange={setLoop} />
                        </StageControl>
                    </>
                }
            >
                <MediaLightboxProvider key={`${variant}-${loop}`} variant={variant} loop={loop} showMetadata>
                    <div className="grid auto-rows-[9rem] grid-cols-2 gap-2 sm:auto-rows-[12rem] sm:grid-cols-4 sm:gap-3">
                        {DEMO_MEDIA_ITEMS.map((item, index) => (
                            <Piece key={item.id} item={item} className={HANGING[index]} />
                        ))}
                    </div>
                </MediaLightboxProvider>
            </Stage>

            <Stage
                title="Files with no picture"
                description="Each still says what it is at a glance."
                code={'<MediaPreview item={file} mode="tile" />'}
                className="grid grid-cols-2 gap-3 sm:grid-cols-4"
            >
                {PLAIN_FILES.map((item) => (
                    <div key={item.id} className="h-44 w-full min-w-0">
                        <MediaPreview item={toMediaViewerItem(item)} mode="tile" />
                    </div>
                ))}
            </Stage>

            <Facts
                items={[
                    {
                        title: 'The library is next door',
                        text: 'Signed in, the same tiles and viewer make up the media library, with search, uploads and quarantine.',
                    },
                    {
                        title: 'Films show a frame',
                        text: 'With no poster of its own a film shows its first frame and its length, and runs when you point at it.',
                    },
                    {
                        title: 'A link can open it',
                        text: 'syncWithUrl puts the open piece in the address, so a link leads straight to it.',
                    },
                ]}
            />
        </div>
    );
}
