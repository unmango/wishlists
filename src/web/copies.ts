import type { GiftCopy, GiftItem } from './api';
import { toNumber } from './format';
import { shareTotal } from './shares';

/**
 * True once gift-givers take every copy of an item, one by one or as a group gift. An open-ended item never counts as taken.
 * Saved copies from older releases have no open-ended flag.
 */
export function isTaken(item: { quantity: number | string; copies: readonly unknown[]; openEnded?: boolean }) {
  return !item.openEnded && item.copies.length >= (toNumber(item.quantity) ?? 1);
}

/** How a gift-giver sees an item's copies: how many the owner wants, how many gift-givers took, and what that means for me. */
export function copyState(item: GiftItem, meId: string) {
  const quantity = toNumber(item.quantity) ?? 1;
  const taken = item.copies.length;
  return {
    quantity,
    taken,
    free: !isTaken(item),
    progress: item.openEnded ? `${taken} giving` : `${Math.min(taken, quantity)} of ${quantity} taken`,
    // Once the owner lowers the quantity, the last copies gift-givers took are the extras. An open-ended item has none.
    wantsFewer: !item.openEnded && item.copies.slice(quantity).some(c => c.givers.some(g => g.id === meId)),
  };
}

export type GroupGiftState = { total: number | undefined; stillNeeded?: number; covered?: true };

/**
 * Counts a group gift's shares against the item's price, read fresh each time so every price edit the owner makes reaches the result.
 * Items without a price (or with a price of 0), and open-ended items, get the total only.
 */
export function groupGiftState(
  item: { price: GiftItem['price']; openEnded?: boolean },
  copy: GiftCopy,
): GroupGiftState {
  const total = shareTotal(copy);
  const price = toNumber(item.price);
  if (!price || item.openEnded) return { total };
  // Round to cents so float sums like 0.1 + 0.2 never leave a stray fraction.
  const stillNeeded = Math.round((price - (total ?? 0)) * 100) / 100;
  return stillNeeded > 0 ? { total, stillNeeded } : { total, covered: true };
}
