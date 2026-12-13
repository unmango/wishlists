import { describe, expect, test } from 'bun:test';
import { wishlistName } from './format';

describe('wishlistName', () => {
  test('uses the title the owner gave the wishlist', () => {
    expect(wishlistName('Winter wants', 'Ada Example')).toBe('Winter wants');
  });

  test('names an untitled wishlist after its owner', () => {
    expect(wishlistName(null, 'Ada Example')).toBe('Ada Example’s wishlist');
  });
});
