import { describe, expect, test } from 'bun:test';
import type { GiftItem } from './api';
import { copyState } from './copies';

const me = 'me';
const solo = (id: string) => ({ groupGiftId: null, givers: [{ id, name: id }] });

function item(quantity: number, copies: GiftItem['copies'], openEnded = false): GiftItem {
  return {
    id: 'i',
    name: 'Board game',
    link: null,
    price: null,
    notes: null,
    reallyWant: false,
    removedByOwner: false,
    thumbnail: null,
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
    expect(copyState(item(1, copies, true), me)).toMatchObject({ taken: 5, free: true });
    expect(copyState(item(1, [], true), me).free).toBe(true);
  });

  test('counts the gift-givers giving an open-ended item for the progress label', () => {
    expect(copyState(item(1, [solo('bob'), solo('cy'), solo(me)], true), me).progress).toBe('3 giving');
  });

  test('never tells a gift-giver the owner wants fewer of an open-ended item', () => {
    expect(copyState(item(1, [solo('bob'), solo(me), solo(me)], true), me).wantsFewer).toBe(false);
  });
});
