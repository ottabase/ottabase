import type { MenuItemDto } from '@ottabase/ottamenu';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { changedPlaces } from '../../MenusListPage';
import type { MenuSlotAssignmentItem } from '../../brand/brandApi';
import { MenuTree } from '../MenuTree';
import { misfit, placeOf, placesFor, sayPlaces } from '../places';
import {
    addItem,
    closedBy,
    flatten,
    landing,
    moveTo,
    nudge,
    planSave,
    problemOf,
    removeItem,
    sayMenuChanges,
    slugOf,
} from '../tree';

const item = (
    id: string,
    parentId: string | null,
    sortOrder: number,
    more: Partial<MenuItemDto> = {},
): MenuItemDto => ({
    id,
    menuId: 'm',
    parentId,
    name: id.toUpperCase(),
    link: `/${id}`,
    newTab: false,
    authRequired: false,
    description: null,
    image: null,
    tooltip: null,
    sortOrder,
    ...more,
});

/** a, b(b1(b2)), c */
const menu = [item('a', null, 0), item('b', null, 1), item('b1', 'b', 0), item('b2', 'b1', 0), item('c', null, 2)];
const shape = (items: MenuItemDto[]) => flatten(items).map((row) => `${'.'.repeat(row.depth)}${row.item.id}`);

describe('moving', () => {
    const restWithout = (id: string) => {
        const gone = new Set([id]);
        for (const row of flatten(menu)) if (row.parentId && gone.has(row.parentId)) gone.add(row.item.id);
        return flatten(menu).filter((row) => !gone.has(row.item.id));
    };

    it('lets the rows around a gap say how deep it can go', () => {
        const rest = restWithout('c');
        // Under b2, at the end: anywhere from the top level to inside b2
        expect(landing(rest, 4, -3)).toMatchObject({ parentId: null, depth: 0 });
        expect(landing(rest, 4, 1)).toMatchObject({ parentId: 'b', depth: 1 });
        expect(landing(rest, 4, 9)).toMatchObject({ parentId: 'b2', depth: 3 });
        // Between b and b1 it can only be b's first child
        expect(landing(rest, 2, 0)).toMatchObject({ parentId: 'b', depth: 1 });
        expect(landing(rest, 0, 5)).toMatchObject({ parentId: null, depth: 0 });
    });

    it('takes the branch along and never into itself', () => {
        const rest = restWithout('b');
        expect(rest.map((row) => row.item.id)).toEqual(['a', 'c']);
        const moved = moveTo(menu, 'b', landing(rest, 1, 1));
        expect(shape(moved)).toEqual(['a', '.b', '..b1', '...b2', 'c']);
    });

    it('goes one step at a time from the keyboard, and stops at the ends', () => {
        expect(shape(nudge(menu, 'c', 'up')!)).toEqual(['a', 'c', 'b', '.b1', '..b2']);
        expect(shape(nudge(menu, 'a', 'down')!)).toEqual(['b', '.b1', '..b2', 'a', 'c']);
        expect(shape(nudge(menu, 'c', 'in')!)).toEqual(['a', 'b', '.b1', '..b2', '.c']);
        expect(shape(nudge(menu, 'b2', 'out')!)).toEqual(['a', 'b', '.b1', '.b2', 'c']);
        expect(nudge(menu, 'a', 'up')).toBeNull();
        expect(nudge(menu, 'a', 'in')).toBeNull();
        expect(nudge(menu, 'a', 'out')).toBeNull();
        expect(nudge(menu, 'c', 'down')).toBeNull();
    });

    it('puts a new item right after the one it was made from', () => {
        const made = addItem(menu, 'm', { parentId: null, afterId: 'a' });
        expect(shape(made.items)).toEqual(['a', made.id, 'b', '.b1', '..b2', 'c']);
        const last = addItem(menu, 'm', { parentId: 'b' });
        expect(shape(last.items)).toEqual(['a', 'b', '.b1', '..b2', `.${last.id}`, 'c']);
    });
});

describe('saving', () => {
    it('sends nothing for a menu nobody touched, even an untidy one', () => {
        const untidy = [item('a', 'gone', 0, { description: '', name: 'A ' }), item('b', null, 0), item('c', null, 0)];
        expect(planSave(untidy, untidy)).toEqual([]);
        expect(sayMenuChanges(menu, menu)).toEqual([]);
    });

    it('creates parents before children, moves into them, then deletes children before parents', () => {
        const parent = addItem(menu, 'm', { parentId: null });
        const child = addItem(parent.items, 'm', { parentId: parent.id });
        const named = child.items.map((entry) => (entry.id.startsWith('new-') ? { ...entry, name: 'N' } : entry));
        // b2 leaves the branch that is about to go
        const rest = flatten(named).filter((row) => row.item.id !== 'b2');
        const moved = moveTo(named, 'b2', { parentId: parent.id, depth: 1, gap: rest.length });
        const plan = planSave(menu, removeItem(moved, 'b'));
        expect(plan.map((step) => step.do)).toEqual(['create', 'create', 'update', 'delete', 'delete']);
        expect(plan[0]).toMatchObject({ item: { id: parent.id } });
        expect(plan[1]).toMatchObject({ item: { id: child.id, parentId: parent.id } });
        expect(plan.find((step) => step.do === 'update' && step.id === 'b2')).toMatchObject({
            change: { parentId: parent.id },
        });
        expect(plan.slice(-2)).toEqual([
            { do: 'delete', id: 'b1' },
            { do: 'delete', id: 'b' },
        ]);
    });

    it('sends only the fields that changed, and says what they were', () => {
        const next = menu.map((entry) => (entry.id === 'a' ? { ...entry, name: 'Home' } : entry));
        expect(planSave(menu, next)).toEqual([{ do: 'update', id: 'a', change: { name: 'Home' } }]);
        expect(sayMenuChanges(menu, next)).toEqual(['1 changed item']);
        expect(sayMenuChanges(menu, nudge(next, 'c', 'up')!)).toEqual(['1 changed item', 'the order']);
        expect(sayMenuChanges(menu, removeItem(menu, 'b'))).toEqual(['3 deleted items']);
    });

    it('turns an empty address into a label only when it has something under it', () => {
        const next = menu.map((entry) => ({ ...entry, link: '' }));
        const links = Object.fromEntries(
            planSave(menu, next).flatMap((step) => (step.do === 'update' ? [[step.id, step.change.link]] : [])),
        );
        expect(links).toEqual({ a: '/', b: '#', b1: '#', b2: '/', c: '/' });
    });
});

it('says what is wrong with an item', () => {
    expect(problemOf(item('a', null, 0, { name: ' ' }), false)).toMatchObject({ stops: true });
    expect(problemOf(item('a', null, 0, { link: 'about' }), false)?.text).toMatch(/slash/);
    expect(problemOf(item('a', null, 0, { link: '#' }), false)?.text).toMatch(/does nothing/);
    expect(problemOf(item('a', null, 0, { link: '' }), false)?.text).toMatch(/home page/);
    expect(problemOf(item('a', null, 0, { link: '' }), true)).toBeNull();
    for (const link of ['/x', 'https://x.com', 'mailto:a@b.c', '#top']) {
        expect(problemOf(item('a', null, 0, { link }), false)).toBeNull();
    }
});

it('knows who hides an item from visitors', () => {
    const items = [item('a', null, 0, { authRequired: true }), item('b', 'a', 0), item('c', null, 1)];
    expect(['a', 'b', 'c'].map((id) => closedBy(items, id)?.id ?? null)).toEqual(['a', 'a', null]);
});

it('makes a code name from a name', () => {
    expect(slugOf('Café & Tea: Main Menu')).toBe('cafe-tea-main-menu');
    expect(slugOf('മെനു')).toBe('');
});

describe('the tree on screen', () => {
    function Harness({ start = menu }: { start?: MenuItemDto[] }) {
        const [items, setItems] = useState(start);
        return (
            <>
                <MenuTree menuId="m" items={items} onChange={setItems} full={false} />
                <output data-testid="shape">{shape(items).join(' ')}</output>
            </>
        );
    }
    const order = () => screen.getByTestId('shape').textContent;

    it('moves an item with the arrow keys, keeps the focus on it and says where it is', () => {
        render(<Harness />);
        const handle = screen.getByRole('button', { name: 'Move C' });
        handle.focus();
        fireEvent.keyDown(handle, { key: 'ArrowUp' });
        expect(order()).toBe('a c b .b1 ..b2');
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move C' }));
        expect(screen.getByText('C, 2 of 3 at the top level')).toBeInTheDocument();
        fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
        expect(screen.getByText('C, 1 of 1 under A')).toBeInTheDocument();
    });

    it('starts the next item on Enter and takes a blank one back on Backspace', async () => {
        render(<Harness />);
        fireEvent.keyDown(screen.getByRole('textbox', { name: 'Address of A' }), { key: 'Enter' });
        const names = () => screen.getAllByRole('textbox', { name: 'Name' });
        await waitFor(() => expect(document.activeElement).toBe(names()[1]));
        expect(names()).toHaveLength(6);
        fireEvent.keyDown(document.activeElement!, { key: 'Backspace' });
        expect(order()).toBe('a b .b1 ..b2 c');
        await waitFor(() => expect(document.activeElement).toBe(names()[0]));
    });

    it('asks before it deletes, and says what goes with it', () => {
        render(<Harness />);
        fireEvent.click(screen.getByRole('button', { name: 'Delete B' }));
        expect(order()).toBe('a b .b1 ..b2 c');
        expect(screen.getByText(/The 2 items under it go too/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(order()).toBe('a b .b1 ..b2 c');
        fireEvent.click(screen.getByRole('button', { name: 'Delete B' }));
        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
        expect(order()).toBe('a c');
    });
});

describe('places', () => {
    const at = (slotName: string, menuId = 'm', renderType: MenuSlotAssignmentItem['renderType'] = 'navbar') => ({
        slotName,
        menuId,
        renderType,
        sortOrder: 0,
    });

    it('says where a menu is', () => {
        expect(sayPlaces('m', [at('header-nav'), at('footer-nav', 'm', 'footer'), at('sidebar-nav', 'other')])).toBe(
            'In the header as a bar and in the footer as a footer line.',
        );
        expect(sayPlaces('x', [at('header-nav')])).toBeNull();
    });

    it('keeps a place the code made up, and offers each one once', () => {
        const slots = placesFor([at('promo-strip'), at('header-nav')]).map((place) => place.slot);
        expect(slots).toContain('promo-strip');
        expect(new Set(slots).size).toBe(slots.length);
    });

    it('warns about a way of drawing the place was not made for', () => {
        expect(misfit(placeOf('header-nav'), 'sidebar')).toMatch(/Too tall/);
        expect(misfit(placeOf('header-nav'), 'mega')).toBeNull();
        expect(misfit(placeOf('promo-strip'), 'sidebar')).toBeNull();
    });

    it('names only the places that changed, whatever order the list is in', () => {
        const saved = [at('header-nav'), at('footer-nav', 'm', 'footer')];
        expect(changedPlaces(saved, [...saved].reverse())).toEqual([]);
        expect(changedPlaces(saved, [saved[0]])).toEqual(['Footer']);
        expect(changedPlaces(saved, [at('header-nav', 'm', 'mega'), saved[1]])).toEqual(['Header']);
    });
});
