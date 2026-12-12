import { z } from 'zod';
import type { GiftCopy } from './api';
import { toNumber } from './format';
import { cleanPrice, isPlainPrice } from './itemRules';

/** Turns a typed share into an amount, or null when the gift-giver emptied the box to clear it. Mirrors the API's checks. */
export const shareSchema = z
  .string()
  .transform(cleanPrice)
  .refine(v => v === '' || (isPlainPrice(v) && Number(v) > 0), 'Enter an amount like 20 or 20.50.')
  .transform(v => (v === '' ? null : Number(v)));

/** The sum of the shares in a group gift, or undefined while nobody has set one. */
export function shareTotal(copy: GiftCopy): number | undefined {
  const shares = copy.givers.map(g => toNumber(g.share)).filter(x => x !== undefined);
  return shares.length > 0 ? shares.reduce((sum, x) => sum + x, 0) : undefined;
}
