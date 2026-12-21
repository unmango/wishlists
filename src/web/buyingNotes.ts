import { z } from 'zod';
import type { GiftCopy } from './api';
import { itemLimits } from './itemRules';

/** Turns a typed buying note into its text, or null when the gift-giver emptied the box to clear it. Mirrors the API's checks. */
export const buyingNoteSchema = z
  .string()
  .trim()
  .max(itemLimits.buyingNote, `Keep your buying note to ${itemLimits.buyingNote} characters.`)
  .transform(v => (v === '' ? null : v));

/** Which of my own copies of an item the copy at `index` is, counted from zero, as the API names them. */
export function soloCopyNumber(copies: readonly GiftCopy[], index: number, meId: string): number {
  return copies.slice(0, index).filter(c => !c.groupGiftId && c.givers.some(g => g.id === meId)).length;
}
