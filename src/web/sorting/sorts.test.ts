import { describe, expect, test } from 'bun:test';
import { type Group, groupOf, type Sort, sortItems, sortLabel, takenGroups, toSort } from './sorts';

type Item = { name: string; reallyWant: boolean; price: number | string | null };
const item = (name: string, reallyWant = false, price: number | string | null = null): Item => ({
  name,
  reallyWant,
  price,
});
const names = (items: Item[], sort: Sort) => sortItems(items, sort).map(x => x.name);

describe('sortItems', () => {
  const items = [
    item('A', false, 20),
    item('B', true, null),
    item('C', false, '5.5'),
    item('D', true, 20),
    item('E', false, null),
  ];

  test('order keeps the owner’s order', () => {
    expect(names(items, 'order')).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  test('really want first groups really-want items on top, keeping the order inside each group', () => {
    expect(names(items, 'reallyWant')).toEqual(['B', 'D', 'A', 'C', 'E']);
  });

  test('price high to low puts no-price items last, and ties keep the order', () => {
    expect(names(items, 'priceHigh')).toEqual(['A', 'D', 'C', 'B', 'E']);
  });

  test('price low to high puts no-price items last too, and ties keep the order', () => {
    expect(names(items, 'priceLow')).toEqual(['C', 'A', 'D', 'B', 'E']);
  });

  test('a free item has a price', () => {
    expect(names([item('None'), item('Free', false, 0)], 'priceLow')).toEqual(['Free', 'None']);
    expect(names([item('None'), item('Free', false, 0)], 'priceHigh')).toEqual(['Free', 'None']);
  });

  test('never changes the list it was given', () => {
    const copy = [...items];
    sortItems(items, 'priceLow');
    expect(items).toEqual(copy);
  });
});

describe('takenGroups', () => {
  type Copied = Item & {
    id: string;
    quantity: number;
    copies: { groupGiftId: string | null }[];
    removedByOwner: boolean;
    openEnded?: boolean;
  };
  const solo = { groupGiftId: null };
  const withCopies = (name: string, price: number, taken = 0, quantity = 1, removedByOwner = false): Copied => ({
    ...item(name, false, price),
    id: name,
    quantity,
    copies: Array.from({ length: taken }, () => solo),
    removedByOwner,
  });
  const groups = (items: Copied[], sort: Sort, kept?: ReadonlyMap<string, Group>) => {
    const { available, taken, removed } = takenGroups(items, sort, kept);
    return { available: available.map(x => x.name), taken: taken.map(x => x.name), removed: removed.map(x => x.name) };
  };

  const items = [
    withCopies('A', 30, 1),
    withCopies('B', 10),
    withCopies('C', 20, 1),
    withCopies('D', 40),
    withCopies('E', 5, 1, 1, true),
  ];

  test('puts taken items below the available ones under every sort, and sorts inside each group', () => {
    expect(groups(items, 'order')).toEqual({ available: ['B', 'D'], taken: ['A', 'C'], removed: ['E'] });
    expect(groups(items, 'priceLow')).toEqual({ available: ['B', 'D'], taken: ['C', 'A'], removed: ['E'] });
    expect(groups(items, 'priceHigh')).toEqual({ available: ['D', 'B'], taken: ['A', 'C'], removed: ['E'] });
    const wanted = [
      withCopies('A', 10, 1),
      { ...withCopies('B', 10), reallyWant: true },
      withCopies('C', 10),
      withCopies('D', 10, 1),
    ];
    expect(groups([...wanted, { ...withCopies('E', 10, 1), reallyWant: true }], 'reallyWant'))
      .toEqual({ available: ['B', 'C'], taken: ['E', 'A', 'D'], removed: [] });
  });

  test('ties inside a group keep the owner’s order', () => {
    const tied = [withCopies('A', 10, 1), withCopies('B', 10), withCopies('C', 10, 1), withCopies('D', 10)];
    expect(groups(tied, 'priceLow')).toEqual({ available: ['B', 'D'], taken: ['A', 'C'], removed: [] });
  });

  test('keeps an open-ended item among the available ones, however many gift-givers took one', () => {
    expect(groups([withCopies('A', 10, 1), { ...withCopies('B', 10, 5), openEnded: true }], 'order'))
      .toEqual({ available: ['B'], taken: ['A'], removed: [] });
  });

  test('keeps a partly taken item among the available ones', () => {
    expect(groups([withCopies('A', 10, 1, 2)], 'order').available).toEqual(['A']);
  });

  test('counts an item as taken once a group gift takes the last copy', () => {
    const last = { ...withCopies('A', 10, 1, 2), copies: [solo, { groupGiftId: 'g' }] };
    expect(groups([last], 'order').taken).toEqual(['A']);
  });

  test('puts removed items in their own group, taken or not', () => {
    expect(groups([withCopies('A', 10, 0, 1, true), withCopies('B', 10, 1)], 'order'))
      .toEqual({ available: [], taken: ['B'], removed: ['A'] });
  });

  test('names the group that holds each item', () => {
    expect(items.map(groupOf)).toEqual(['taken', 'available', 'taken', 'available', 'removed']);
  });

  test('keeps a kept item in the group it held when the gift-giver acted on it', () => {
    // The gift-giver marked B while it was available and undid C while it was taken, which flipped both.
    const now = [withCopies('A', 30, 1), withCopies('B', 10, 1), withCopies('C', 20), withCopies('D', 40)];
    const kept = new Map<string, Group>([['B', 'available'], ['C', 'taken']]);
    expect(groups(now, 'order', kept)).toEqual({ available: ['B', 'D'], taken: ['A', 'C'], removed: [] });
    expect(groups(now, 'priceLow', kept)).toEqual({ available: ['B', 'D'], taken: ['C', 'A'], removed: [] });
  });

  test('moves items other gift-givers take while the kept ones hold their place', () => {
    const now = [withCopies('A', 10, 1), withCopies('B', 10, 1), withCopies('C', 10)];
    expect(groups(now, 'order', new Map([['B', 'available']]))).toEqual({
      available: ['B', 'C'],
      taken: ['A'],
      removed: [],
    });
  });

  test('counts only the taken items nobody kept', () => {
    const now = [withCopies('A', 10, 1), withCopies('B', 10), withCopies('C', 10, 1)];
    expect(takenGroups(now, 'order').takenCount).toBe(2);
    expect(takenGroups(now, 'order', new Map([['A', 'taken']])).takenCount).toBe(1);
    expect(takenGroups([withCopies('B', 10)], 'order').takenCount).toBe(0);
  });

  test('never changes the list it was given', () => {
    const copy = [...items];
    takenGroups(items, 'priceLow', new Map([['A', 'available']]));
    expect(items).toEqual(copy);
  });
});

describe('sortLabel', () => {
  test('names the order after the owner, or "My order" on your own list', () => {
    expect(sortLabel('order', 'Bob')).toBe('Bob’s order');
    expect(sortLabel('order', undefined)).toBe('My order');
    expect(sortLabel('priceHigh', 'Bob')).toBe('Price high to low');
  });
});

describe('toSort', () => {
  test('uses the order for anything unknown', () => {
    expect(toSort('priceLow')).toBe('priceLow');
    expect(toSort('price')).toBe('order');
    expect(toSort(null)).toBe('order');
  });
});
