import { z } from 'zod';
import { ApiError, isTrouble, type ItemRequest, type OwnItem, troubleMessage } from '../api';
import { toNumber } from '../format';
import { cleanPrice, isPlainPrice, isWebLink, itemLimits } from '../itemRules';

/** What the item form's inputs hold, all as typed. */
export type ItemFields = {
  name: string;
  link: string;
  price: string;
  notes: string;
  reallyWant: boolean;
  quantity: string;
  goodForGroupGift: boolean;
  openEnded: boolean;
};

/** One message per field, plus `form` for anything that isn't about a single field. */
export type ItemErrors = Partial<Record<keyof ItemFields | 'form', string>>;

const fieldNames = [
  'name',
  'link',
  'price',
  'notes',
  'reallyWant',
  'quantity',
  'goodForGroupGift',
  'openEnded',
] as const satisfies (keyof ItemFields)[];

/** Turns what was typed into an ItemRequest. Mirrors the API's own checks so most mistakes never leave the phone. */
export const itemSchema = z.object({
  name: z.string().trim().min(1, 'Give it a name.').max(itemLimits.name, 'Keep the name under 200 characters.'),
  link: z
    .string()
    .trim()
    .refine(v => v === '' || (v.length <= itemLimits.link && isWebLink(v)), 'Enter a link that starts with https://.')
    .transform(v => v || null),
  price: z
    .string()
    .transform(cleanPrice)
    .refine(v => v === '' || isPlainPrice(v), 'Enter a price like 24 or 24.99.')
    .transform(v => (v === '' ? null : Number(v))),
  notes: z.string().trim().max(itemLimits.notes, 'Keep notes under 2,000 characters.').transform(v => v || null),
  reallyWant: z.boolean(),
  quantity: z.string().trim(),
  goodForGroupGift: z.boolean(),
  openEnded: z.boolean(),
})
  // An open-ended item ignores its quantity, even one hidden mid-edit. An empty quantity leaves the API to pick one.
  .refine(v => v.openEnded || v.quantity === '' || isQuantity(v.quantity), {
    path: ['quantity'],
    message: 'Enter a number from 1 to 99.',
  })
  .transform(v => ({
    ...v,
    quantity: v.openEnded || v.quantity === '' ? null : Number(v.quantity),
  })) satisfies z.ZodType<ItemRequest, ItemFields>;

function isQuantity(value: string) {
  return /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= itemLimits.quantity;
}

export const emptyFields: ItemFields = {
  name: '',
  link: '',
  price: '',
  notes: '',
  reallyWant: false,
  quantity: '1',
  goodForGroupGift: false,
  openEnded: false,
};

export function fieldsFrom(item: OwnItem | null): ItemFields {
  if (!item) return emptyFields;
  const price = toNumber(item.price);
  return {
    name: item.name,
    link: item.link ?? '',
    price: price === undefined ? '' : String(price),
    notes: item.notes ?? '',
    reallyWant: item.reallyWant,
    // The API brings an open-ended item's quantity back at the copies taken, so the form leaves it empty.
    quantity: item.openEnded ? '' : String(toNumber(item.quantity) ?? 1),
    goodForGroupGift: item.goodForGroupGift,
    openEnded: item.openEnded,
  };
}

export function validationErrors(error: z.ZodError<z.infer<typeof itemSchema>>): ItemErrors {
  const { fieldErrors } = z.flattenError(error);
  return Object.fromEntries(fieldNames.flatMap(f => (fieldErrors[f]?.[0] ? [[f, fieldErrors[f][0]]] : [])));
}

/** Errors from a failed save, with the API's field errors mapped onto the form's fields. */
export function saveErrors(error: unknown, fallback: string): ItemErrors {
  // The member's input stays in the form, so they can save it again once the server answers.
  if (isTrouble(error) || !(error instanceof ApiError)) return { form: `${troubleMessage} ${fallback}` };
  const fields = error.fieldErrors;
  return {
    form: error.message,
    ...Object.fromEntries(fieldNames.flatMap(f => (fields[f.toLowerCase()] ? [[f, fields[f.toLowerCase()]]] : []))),
  };
}
