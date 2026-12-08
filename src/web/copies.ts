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
    // Once the owner lowers the quantity, the last copies gift-givers took are the extras.
    wantsFewer: item.copies.slice(quantity).some(c => c.givers.some(g => g.id === meId)),
  };
}
