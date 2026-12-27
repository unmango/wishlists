import { describe, expect, test } from 'bun:test';
import type { GiftItem } from './api';
import { copyState, groupGiftState } from './copies';

const me = 'me';
const solo = (id: string) => ({ groupGiftId: null, givers: [{ id, name: id }] });

function item(
  quantity: number,
  copies: GiftItem['copies'],
  price: GiftItem['price'] = null,
  openEnded = false,
): GiftItem {
  return {
    id: 'i',
    name: 'Board game',
    link: null,
    price,
    notes: null,
    reallyWant: false,
    removedByOwner: false,
    thumbnail: null,
    addedAt: '2026-12-01T12:00:00Z',
    quantity,
    goodForGroupGift: false,
    copies,
    openEnded,
  };
}

describe('copyState', () => {
  test('counts a copy as free until gift-givers take every copy', () => {
    expect(copyState(item(2, [solo('bob')]), me)).toMatchObject({ quantity: 2, taken: 1, free: true });
    expect(copyState(item(2, [solo('bob'), solo(me)]), me)).toMatchObject({ taken: 2, free: false });
  });

  test('tells only the holders of the extra copies that the owner wants fewer', () => {
    const copies = [solo('bob'), { groupGiftId: 'g', givers: [{ id: me, name: me }] }];
    expect(copyState(item(1, copies), me).wantsFewer).toBe(true);
    expect(copyState(item(1, copies), 'bob').wantsFewer).toBe(false);
    expect(copyState(item(2, copies), me).wantsFewer).toBe(false);
  });

  test('caps the taken count at the quantity for the progress label', () => {
    expect(copyState(item(1, [solo('bob'), solo(me)]), me).progress).toBe('1 of 1 taken');
    expect(copyState(item(3, [solo('bob')]), me).progress).toBe('1 of 3 taken');
  });

  test('always keeps a copy of an open-ended item available, however many gift-givers took one', () => {
    const copies = Array.from({ length: 5 }, (_, i) => solo(`giver${i}`));
    expect(copyState(item(1, copies, null, true), me)).toMatchObject({ taken: 5, free: true });
    expect(copyState(item(1, [], null, true), me).free).toBe(true);
  });

  test('counts the gift-givers giving an open-ended item for the progress label', () => {
    expect(copyState(item(1, [solo('bob'), solo('cy'), solo(me)], null, true), me).progress).toBe('3 giving');
  });

  test('never tells a gift-giver the owner wants fewer of an open-ended item', () => {
    expect(copyState(item(1, [solo('bob'), solo(me), solo(me)], null, true), me).wantsFewer).toBe(false);
  });
});

describe('groupGiftState', () => {
  const group = (...shares: (number | string | null)[]) => ({
    groupGiftId: 'g',
    givers: shares.map((share, i) => ({ id: `g${i}`, name: `G${i}`, share })),
  });

  test('subtracts the total of the shares from the price to show what is still needed', () => {
    expect(groupGiftState(item(1, [], '60'), group(20, '15.5', null))).toEqual({ total: 35.5, stillNeeded: 24.5 });
  });

  test('shows the whole price as still needed until someone sets a share', () => {
    expect(groupGiftState(item(1, [], 60), group(null))).toEqual({ total: undefined, stillNeeded: 60 });
  });

  test('marks the group gift covered once the shares reach the price, or pass it', () => {
    expect(groupGiftState(item(1, [], 60), group(40, 20))).toEqual({ total: 60, covered: true });
    expect(groupGiftState(item(1, [], 60), group(50, 25))).toEqual({ total: 75, covered: true });
  });

  test('shows only the total for an item without a price', () => {
    expect(groupGiftState(item(1, [], null), group(20, 10))).toEqual({ total: 30 });
    expect(groupGiftState(item(1, [], 0), group(null))).toEqual({ total: undefined });
  });

  test('shows only the total for an open-ended item', () => {
    expect(groupGiftState({ price: 60, openEnded: true }, group(20))).toEqual({ total: 20 });
  });

  test('follows the price the owner sets now', () => {
    const copy = group(30);
    expect(groupGiftState(item(1, [], 40), copy)).toEqual({ total: 30, stillNeeded: 10 });
    expect(groupGiftState(item(1, [], 25), copy)).toEqual({ total: 30, covered: true });
  });
});
