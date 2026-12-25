import { MenuPreview, RENDER_TYPES } from '@/pages/admin/appearance/menus/MenuPreview';
import type { MenuItemDto, MenuRenderType } from '@ottabase/ottamenu';
import { Slider, Switch, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

const item = (id: string, name: string, link: string, extra: Partial<MenuItemDto> = {}): MenuItemDto => ({
    id,
    menuId: 'bakery',
    name,
    link,
    ...extra,
});

/** A bakery's site: four levels, pages with a line about them, one that leaves, and a part for its members. */
const BAKERY: MenuItemDto[] = [
    item('today', 'Today', '/today'),
    item('bread', 'Bread', '/bread', { description: 'Everything out of the oven, by the day it is baked.' }),
    item('daily', 'Every day', '#', { parentId: 'bread' }),
    item('sourdough', 'Sourdough', '/bread/sourdough', {
        parentId: 'daily',
        description: 'Two days in the making.',
    }),
    item('rye', 'Rye', '/bread/rye', { parentId: 'daily', description: 'Dark, close, good for a week.' }),
    item('buns', 'Buns', '/bread/buns', { parentId: 'daily', description: 'They go before eleven.' }),
    item('weekend', 'Weekends', '#', { parentId: 'bread' }),
    item('challah', 'Challah', '/bread/challah', { parentId: 'weekend', description: 'Fridays only.' }),
    item('croissant', 'Croissants', '/bread/croissants', { parentId: 'weekend' }),
    item('almond', 'With almonds', '/bread/croissants/almond', { parentId: 'croissant' }),
    item('visit', 'Visit', '#'),
    item('shops', 'Shops and hours', '/visit/shops', { parentId: 'visit' }),
    item('classes', 'Baking classes', '/visit/classes', { parentId: 'visit' }),
    item('map', 'On the map', 'https://www.openstreetmap.org', { parentId: 'visit', newTab: true }),
    item('story', 'Our story', '/story'),
    item('orders', 'Your orders', '/orders', { authRequired: true }),
    item('standing', 'Standing order', '/orders/standing', { parentId: 'orders' }),
    item('receipts', 'Receipts', '/orders/receipts', { parentId: 'orders' }),
    item('jobs', 'Jobs', '/jobs'),
    item('help', 'Help', '/help'),
].map((entry, sortOrder) => ({ ...entry, sortOrder }));

export function MenusDemoPage() {
    const [type, setType] = useState<MenuRenderType>('mega');
    const [path, setPath] = useState('/bread/rye');
    const [signedIn, setSignedIn] = useState(true);
    const [room, setRoom] = useState(860);
    const switchId = useId();
    const chosen = RENDER_TYPES.find((entry) => entry.id === type)!;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Someone in the admin writes the menu. You decide where it goes and how it is drawn, from the same data." />

            <Stage
                title="One menu, six ways"
                description={`${chosen.for} The links work: go somewhere and the marker follows.`}
                bleed
                code={`import { MenuRenderer } from '@ottabase/ottamenu/render';\n\n<MenuRenderer\n    menu={menu}\n    type="${type}"\n    options={{ isAuthenticated: ${signedIn}, pathname: '${path}' }}\n/>`}
                controls={
                    <>
                        <div className="flex h-9 items-center gap-2.5 text-sm">
                            <Switch id={switchId} checked={signedIn} onCheckedChange={setSignedIn} />
                            <label htmlFor={switchId} className="font-medium text-muted-foreground">
                                Signed in
                            </label>
                        </div>
                        <StageControl label="Window" className="min-w-0 flex-1 basis-60">
                            <Slider
                                value={[room]}
                                onValueChange={([value]) => setRoom(value)}
                                min={320}
                                max={1040}
                                step={10}
                                aria-label="Width of the window"
                                className="max-w-72"
                            />
                            <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                                {room} px
                            </span>
                        </StageControl>
                    </>
                }
            >
                <div className="border-b bg-card px-4 py-3 sm:px-5">
                    <ToggleGroup
                        type="single"
                        value={type}
                        onValueChange={(value) => value && setType(value as MenuRenderType)}
                        aria-label="How it is drawn"
                        className="max-sm:grid max-sm:w-full max-sm:grid-cols-3"
                    >
                        {RENDER_TYPES.map((entry) => (
                            <ToggleGroupItem key={entry.id} value={entry.id}>
                                {entry.name}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                </div>
                <div className="p-4 sm:p-8">
                    <MenuPreview
                        items={BAKERY}
                        type={type}
                        path={path}
                        onGo={setPath}
                        signedIn={signedIn}
                        room={room}
                        className="h-[30rem]"
                    />
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Members only means it',
                        text: 'An item for members takes everything under it along. A visitor never sees a child whose parent is hidden.',
                    },
                    {
                        title: 'The whole of it from the keyboard',
                        text: 'Arrows move, Down goes into a panel, Escape comes back out to where you were.',
                    },
                    {
                        title: 'Put it anywhere',
                        text: (
                            <>
                                A layout names its places, and the admin says which menu goes in which. Try it under{' '}
                                <Link to="/admin/appearance/menus" className="link-line text-foreground">
                                    Menus
                                </Link>
                                .
                            </>
                        ),
                    },
                ]}
            />
        </div>
    );
}
