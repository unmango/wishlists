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
    quantity: 1,
    goodForGroupGift: true,
    copies: [],
    ...overrides,
  };
}

const theirList: GiftWishlist = {
  id: 'w',
  name: 'Bob’s list',
  ownerId: 'bob',
  ownerName: 'Bob Example',
  items: [
    item('bought', { copies: [{ groupGiftId: null, givers: [{ id: 'ada', name: 'Ada' }] }] }),
    item('group', { copies: [{ groupGiftId: 'g', givers: [{ id: 'ada', name: 'Ada' }, { id: 'cy', name: 'Cy' }] }] }),
    item('removed', { removedByOwner: true, copies: [{ groupGiftId: null, givers: [{ id: 'ada', name: 'Ada' }] }] }),
    item('free'),
  ],
};

describe('savedCopyOf', () => {
  test('strips every bought mark and group gift from someone else’s wishlist', () => {
    const saved = savedCopyOf('/api/wishlists/0b6f7c1e-2a8e-4c1e-9d6a-1f2e3d4c5b6a', theirList) as GiftWishlist;

    expect(saved.items.map(x => x.copies)).toEqual([[], [], []]);
    expect(JSON.stringify(saved)).not.toContain('Ada');
  });

  test('drops items the owner removed, since only marks keep them visible', () => {
    const saved = savedCopyOf('/api/wishlists/0b6f7c1e-2a8e-4c1e-9d6a-1f2e3d4c5b6a', theirList) as GiftWishlist;

    expect(saved.items.map(x => x.id)).toEqual(['bought', 'group', 'free']);
  });

  test('keeps the member list, my own wishlist and the status page as they are', () => {
    const body = { any: 'thing' };
    for (const path of ['/api/me', '/api/members', '/api/wishlists/mine', '/api/status-page']) {
      expect(savedCopyOf(path, body)).toBe(body);
    }
  });

  test('never keeps “What I’m buying” or any other response', () => {
    for (const path of ['/api/purchases/mine', '/api/items/x/thumbnail', '/api/wishlists/mine/items', '/auth/logout']) {
      expect(savedCopyOf(path, {})).toBeUndefined();
    }
  });
});
