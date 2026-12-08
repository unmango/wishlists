import { describe, expect, test } from 'bun:test';
import type { GiftItem } from './api';
import { copyState } from './copies';

const me = 'me';
const solo = (id: string) => ({ groupGiftId: null, givers: [{ id, name: id }] });

function item(quantity: number, copies: GiftItem['copies']): GiftItem {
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
  };
}

describe('copyState', () => {
  test('counts a copy as free until gift-givers take every copy', () => {
    expect(copyState(item(2, [solo('bob')]), me)).toMatchObject({ quantity: 2, taken: 1, free: true });
    expect(copyState(item(2, [solo('bob'), solo(me)]), me)).toMatchObject({ taken: 2, free: false });
  });

  test('tells holders the owner wants fewer once the owner lowers the quantity below the taken copies', () => {
    const copies = [solo('bob'), { groupGiftId: 'g', givers: [{ id: me, name: me }] }];
    expect(copyState(item(1, copies), me).wantsFewer).toBe(true);
    expect(copyState(item(1, copies), 'cy').wantsFewer).toBe(false);
    expect(copyState(item(2, copies), me).wantsFewer).toBe(false);
  });

  test('caps the taken count at the quantity for the progress label', () => {
    expect(copyState(item(1, [solo('bob'), solo(me)]), me).progress).toBe('1 of 1 taken');
    expect(copyState(item(3, [solo('bob')]), me).progress).toBe('1 of 3 taken');
  });
});
