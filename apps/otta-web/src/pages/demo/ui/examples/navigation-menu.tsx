import {
    NavigationMenu,
    NavigationMenuContent,
    NavigationMenuIndicator,
    NavigationMenuItem,
    NavigationMenuLink,
    NavigationMenuList,
    NavigationMenuTrigger,
    navigationMenuTriggerStyle,
} from '@ottabase/ui';

const DOORS = {
    'What we print': [
        ['Invitations', 'One or two colours, on cotton'],
        ['Calling cards', 'Thick enough to stand up'],
        ['Bookplates', 'Gummed, in sheets of six'],
        ['Posters', 'Up to A3, from wood type'],
    ],
    'The shop': [
        ['The presses', 'Two of them, and their names'],
        ['Visit', 'Any weekday, from the side door'],
    ],
};

export default function NavigationMenuExample() {
    return (
        <div className="flex min-h-72 sm:min-h-56 w-full items-start justify-center">
            <NavigationMenu defaultValue="What we print">
                <NavigationMenuList>
                    {Object.entries(DOORS).map(([name, places]) => (
                        <NavigationMenuItem key={name} value={name}>
                            <NavigationMenuTrigger>{name}</NavigationMenuTrigger>
                            <NavigationMenuContent>
                                <ul className="grid w-[17rem] gap-1 p-2 sm:w-[30rem] sm:grid-cols-2">
                                    {places.map(([title, line]) => (
                                        <li key={title}>
                                            <NavigationMenuLink
                                                href="#navigation-menu"
                                                className="flex flex-col gap-0.5 rounded-sm px-3 py-2.5 text-sm transition duration-fast ease-theme hover:bg-accent hover:text-accent-foreground"
                                            >
                                                <span className="font-medium">{title}</span>
                                                <span className="text-[0.8125rem] text-muted-foreground">{line}</span>
                                            </NavigationMenuLink>
                                        </li>
                                    ))}
                                </ul>
                            </NavigationMenuContent>
                        </NavigationMenuItem>
                    ))}
                    <NavigationMenuItem>
                        <NavigationMenuLink href="#navigation-menu" className={navigationMenuTriggerStyle()}>
                            Prices
                        </NavigationMenuLink>
                    </NavigationMenuItem>
                    <NavigationMenuIndicator />
                </NavigationMenuList>
            </NavigationMenu>
        </div>
    );
}
