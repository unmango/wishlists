import { describe, expect, test } from 'bun:test';
import { formatAdded, wishlistName } from './format';

describe('wishlistName', () => {
  test('uses the title the owner gave the wishlist', () => {
    expect(wishlistName('Winter wants', 'Ada Example')).toBe('Winter wants');
  });

  test('names an untitled wishlist after its owner', () => {
    expect(wishlistName(null, 'Ada Example')).toBe('Ada Example’s wishlist');
  });
});

describe('formatAdded', () => {
  const now = new Date(2026, 11, 27);

  test('leaves the year out for this year', () => {
    expect(formatAdded(new Date(2026, 11, 3, 12).toISOString(), now)).toBe('Added Dec 3');
  });

  test('shows the year for an earlier year', () => {
    expect(formatAdded(new Date(2025, 10, 28, 12).toISOString(), now)).toBe('Added Nov 28, 2025');
  });

  test('gives nothing for a saved copy from before added dates', () => {
    expect(formatAdded(undefined, now)).toBeUndefined();
  });
});
