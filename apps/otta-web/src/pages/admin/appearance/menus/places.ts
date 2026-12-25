import { BUILT_IN_MENU_SLOTS } from '@ottabase/ottalayout';
import type { MenuRenderType } from '@ottabase/ottamenu';
import type { MenuSlotAssignmentItem } from '../brand/brandApi';

export interface Place {
    slot: string;
    name: string;
    /** What happens there, and what is there with no menu. */
    about: string;
    /** The ways of drawing a menu that suit it, the best first. */
    suits: MenuRenderType[];
    /** False: the app's own layouts never look at it. */
    drawn: boolean;
}

const PLACES: Record<string, Omit<Place, 'slot'>> = {
    'header-nav': {
        name: 'Header',
        about: 'The top line of the public pages. Empty, it shows the app’s own links.',
        suits: ['navbar', 'mega', 'flyout'],
        drawn: true,
    },
    'sidebar-nav': {
        name: 'Side',
        about: 'On layouts with links down the side. Empty, it shows the app’s own links.',
        suits: ['sidebar'],
        drawn: true,
    },
    'mobile-nav': {
        name: 'Phone menu',
        about: 'Behind the button on a phone. Empty, it repeats the header’s menu.',
        suits: ['sidebar'],
        drawn: true,
    },
    'footer-nav': {
        name: 'Footer',
        about: 'The end of every page with a footer. A menu here takes the place of all of it.',
        suits: ['footer'],
        drawn: true,
    },
    'user-menu': {
        name: 'Account menu',
        about: 'The app draws its own. A menu here shows only where your code asks for user-menu.',
        suits: ['dropdown'],
        drawn: false,
    },
    'admin-nav': {
        name: 'Admin',
        about: 'The admin has its own list. A menu here shows only where your code asks for admin-nav.',
        suits: ['sidebar'],
        drawn: false,
    },
};
const ORDER = ['header-nav', 'mobile-nav', 'sidebar-nav', 'footer-nav'];

/** A place by its name. One your code made up keeps the name the code uses. */
export const placeOf = (slot: string): Place => ({
    slot,
    ...(PLACES[slot] ?? {
        name: slot,
        about: 'A place of your own: it shows where your code asks for it.',
        suits: [],
        drawn: true,
    }),
});

/** Every place to offer: the ones the layouts draw, then the named ones they do not, then any already in use. */
export function placesFor(assignments: MenuSlotAssignmentItem[]): Place[] {
    const slots = [...ORDER, ...BUILT_IN_MENU_SLOTS, ...assignments.map((item) => item.slotName)];
    return [...new Set(slots)].map(placeOf);
}

const DRAWN_AS: Record<MenuRenderType, string> = {
    navbar: 'a bar',
    mega: 'a mega menu',
    flyout: 'a flyout',
    sidebar: 'a list',
    dropdown: 'a dropdown',
    footer: 'a footer line',
};

/** Where a menu is, in a sentence: "In the header as a bar, and in the footer as a footer line." */
export function sayPlaces(menuId: string, assignments: MenuSlotAssignmentItem[]): string | null {
    const said = assignments
        .filter((item) => item.menuId === menuId)
        .map((item) => {
            const { name } = placeOf(item.slotName);
            return `in the ${name === item.slotName ? name : name.toLowerCase()} as ${DRAWN_AS[item.renderType]}`;
        });
    if (!said.length) return null;
    const line = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said[0];
    return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}

/** What to know about a way of drawing in a place it was not made for. */
export function misfit(place: Place, type: MenuRenderType): string | null {
    if (!place.suits.length || place.suits.includes(type)) return null;
    if (place.slot === 'header-nav') return 'Too tall for one line. A bar, a mega menu or a flyout fits the header.';
    if (place.slot === 'footer-nav') {
        return type === 'sidebar'
            ? 'Shows every level, under each other.'
            : 'Opens downwards, past the end of the page.';
    }
    if (type === 'footer') return 'Shows only the top level, on one line.';
    return 'Made for a wide line, and this place is narrow.';
}
