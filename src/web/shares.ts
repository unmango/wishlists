import { z } from 'zod';
import type { GiftCopy } from './api';
import { toNumber } from './format';
import { cleanPrice, isPlainPrice } from './itemRules';

/** Turns a typed share into a number, or null when the gift-giver emptied the box to clear it. Mirrors the API's checks. */
export const shareSchema = z
  .string()
  .transform(cleanPrice)
  .refine(v => v === '' || (isPlainPrice(v) && Number(v) > 0), 'Enter a share like 20 or 20.50.')
  .transform(v => (v === '' ? null : Number(v)));

/** The sum of the shares in a group gift, or undefined while nobody has set one. */
export function shareTotal(copy: GiftCopy): number | undefined {
  const shares = copy.givers.map(g => toNumber(g.share)).filter(x => x !== undefined);
  return shares.length > 0 ? shares.reduce((sum, x) => sum + x, 0) : undefined;
}

/** A gift-giver's first name, or "Someone" when Surprise me hides who it is. */
export const firstName = (name: string | null | undefined) => name?.split(' ')[0] || 'Someone';

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Who is in a group gift. With Surprise me on, the API hides the others, so the label counts them instead. */
export function groupGiftLabel(copy: GiftCopy, meId: string) {
  if (copy.givers.every(g => g.name != null)) {
    return copy.givers.map(g => (g.id === meId ? 'you' : firstName(g.name))).join(', ');
  }
  const others = copy.givers.filter(g => g.id !== meId).length;
  return others < copy.givers.length ? `You and ${plural(others, 'other')}` : plural(others, 'gift-giver');
}
