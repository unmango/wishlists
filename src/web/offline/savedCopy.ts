import type { components } from '../api/schema';

type GiftWishlist = components['schemas']['GiftWishlist'];

const giftWishlistPath = /^\/api\/wishlists\/[0-9a-f-]{36}$/i;
const keptAsIs = new Set(['/api/me', '/api/members', '/api/wishlists/mine']);

/** True for the API answers the saved copy keeps. */
export const keeps = (path: string) => keptAsIs.has(path) || giftWishlistPath.test(path);

/**
 * What the saved copy keeps of an API answer, or undefined when it keeps nothing. Someone else's
 * wishlist loses every bought mark, group gift and write-in before it reaches storage, so none of them lands on disk,
 * where a shared or borrowed phone could show one to the owner.
 */
export function savedCopyOf(path: string, body: unknown): unknown {
  if (keptAsIs.has(path)) return body;
  if (!giftWishlistPath.test(path)) return undefined;

  const list = body as GiftWishlist;
  return {
    ...list,
    // Only marks keep a removed item visible, so dropping the marks drops the item too.
    items: list.items.filter(x => !x.removedByOwner).map(x => ({ ...x, copies: [] })),
    writeIns: [],
  } satisfies GiftWishlist;
}
