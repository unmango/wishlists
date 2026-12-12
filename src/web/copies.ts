import type { GiftItem } from './api';
import { toNumber } from './format';

/** True once gift-givers take every copy of an item, one by one or as a group gift. */
export function isTaken(item: { quantity: number | string; copies: readonly unknown[] }) {
  return item.copies.length >= (toNumber(item.quantity) ?? 1);
}

/** How a gift-giver sees an item's copies: how many the owner wants, how many gift-givers took, and what that means for me. */
export function copyState(item: GiftItem, meId: string) {
  const quantity = toNumber(item.quantity) ?? 1;
  const taken = item.copies.length;
  return {
    quantity,
    taken,
    free: !isTaken(item),
    progress: `${Math.min(taken, quantity)} of ${quantity} taken`,
    // Once the owner lowers the quantity, the last copies gift-givers took are the extras.
    wantsFewer: item.copies.slice(quantity).some(c => c.givers.some(g => g.id === meId)),
  };
}
