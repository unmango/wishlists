import { describe, expect, test } from 'bun:test';
import type { GiftItem, GiftWishlist } from '../api';
import { savedCopyOf } from './savedCopy';

function item(id: string, overrides: Partial<GiftItem> = {}): GiftItem {
  return {
    id,
    name: 'Board game',
    link: null,
    price: null,
    notes: null,
    reallyWant: false,
    removedByOwner: false,
    thumbnail: null,
    addedAt: '2026-12-01T12:00:00Z',
    quantity: 1,
    goodForGroupGift: true,
    copies: [],
    openEnded: false,
    ...overrides,
  };
}

const theirList: GiftWishlist = {
  id: 'w',
  title: 'Bob’s list',
  ownerId: 'bob',
  ownerName: 'Bob Example',
  themeId: 'forest',
  items: [
    item('bought', {
      copies: [{ groupGiftId: null, givers: [{ id: 'ada', name: 'Ada' }], buyingNote: 'The red one' }],
    }),
    item('group', {
      copies: [{
        groupGiftId: 'g',
        givers: [{ id: 'ada', name: 'Ada' }, { id: 'cy', name: 'Cy' }],
        buyingNote: 'Both',
      }],
    }),
    item('removed', { removedByOwner: true, copies: [{ groupGiftId: null, givers: [{ id: 'ada', name: 'Ada' }] }] }),
    item('free'),
  ],
  writeIns: [
    item('written', {
      name: 'Puzzle',
      writer: { id: 'cy', name: 'Cy' },
      copies: [{ groupGiftId: null, givers: [{ id: 'cy', name: 'Cy' }] }],
    }),
    item('idea', { name: 'Kite', writer: { id: 'cy', name: 'Cy' } }),
  ],
};

describe('savedCopyOf', () => {
  test('strips every bought mark, group gift and buying note, and the items the owner removed, from someone else’s wishlist', () => {
    const saved = savedCopyOf('/api/wishlists/0b6f7c1e-2a8e-4c1e-9d6a-1f2e3d4c5b6a', theirList) as GiftWishlist;

    expect(saved.items.map(x => [x.id, x.copies])).toEqual([['bought', []], ['group', []], ['free', []]]);
    expect(JSON.stringify(saved)).not.toContain('Ada');
    expect(JSON.stringify(saved)).not.toContain('buyingNote');
  });

  test('drops every write-in from someone else’s wishlist', () => {
    const saved = savedCopyOf('/api/wishlists/0b6f7c1e-2a8e-4c1e-9d6a-1f2e3d4c5b6a', theirList) as GiftWishlist;

    expect(saved.writeIns).toEqual([]);
    for (const text of ['Puzzle', 'Kite', 'Cy']) expect(JSON.stringify(saved)).not.toContain(text);
  });

  test('keeps the wishlist theme on someone else’s wishlist and on members', () => {
    const saved = savedCopyOf('/api/wishlists/0b6f7c1e-2a8e-4c1e-9d6a-1f2e3d4c5b6a', theirList) as GiftWishlist;
    const members = [{ id: 'bob', wishlistThemeId: 'forest' }];

    expect(saved.themeId).toBe('forest');
    expect(savedCopyOf('/api/members', members)).toEqual([{ id: 'bob', wishlistThemeId: 'forest' }]);
  });

  test('keeps who’s signed in, the member list and my own wishlist as they are', () => {
    const body = { any: 'thing' };
    for (const path of ['/api/me', '/api/members', '/api/wishlists/mine']) {
      expect(savedCopyOf(path, body)).toBe(body);
    }
  });

  test('never keeps “What I’m buying” or any other response', () => {
    for (const path of ['/api/purchases/mine', '/api/items/x/thumbnail', '/api/wishlists/mine/items', '/auth/logout']) {
      expect(savedCopyOf(path, {})).toBeUndefined();
    }
  });
});
