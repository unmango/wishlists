import type { GiftItem } from './api';
import { toNumber } from './format';

/** How a gift-giver sees an item's copies: how many the owner wants, how many gift-givers took, and what that means for me. */
export function copyState(item: GiftItem, meId: string) {
  const quantity = toNumber(item.quantity) ?? 1;
  const taken = item.copies.length;
  return {
    quantity,
    taken,
    free: taken < quantity,
    progress: `${Math.min(taken, quantity)} of ${quantity} taken`,
    // Gift-givers may hold more copies than the owner wants once the owner lowers the quantity.
    wantsFewer: taken > quantity && item.copies.some(c => c.givers.some(g => g.id === meId)),
  };
}
