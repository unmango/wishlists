import { useSWRConfig } from 'swr';
import useSWRMutation from 'swr/mutation';
import {
  type Appearance,
  defaultClient as client,
  type ItemRequest,
  type OwnItem,
  useMutate,
  type WriteInRequest,
} from '../api';
import { forgetAppearance, rememberAppearance } from '../appearance/applyAppearance';

// The hook's `error` holds errors instead of trigger() throwing them.
const options = { throwOnError: false } as const;

/** Refreshes what a change to my own list affects: the list itself and the family item counts. */
function useRefreshMine() {
  const mutate = useMutate();
  return () => Promise.all([mutate(['/api/wishlists/mine']), mutate(['/api/members'])]);
}

/**
 * The server looks for a new link's thumbnail in the background after the save, so refresh my list
 * once more after giving it time. Otherwise the next normal refresh picks it up.
 */
const thumbnailLookupMs = 3000;

function useRefreshMineForThumbnail() {
  const mutate = useMutate();
  return (...saved: (OwnItem | undefined)[]) => {
    if (saved.some(x => x?.link && !x.thumbnail)) {
      setTimeout(() => void mutate(['/api/wishlists/mine']), thumbnailLookupMs);
    }
  };
}

/** Refreshes someone else's list and my purchases after a change to a mark. */
function useRefreshMarks(wishlistId: string) {
  const mutate = useMutate();
  return () =>
    Promise.all([
      mutate(['/api/wishlists/{id}', { params: { path: { id: wishlistId } } }]),
      mutate(['/api/purchases/mine']),
    ]);
}

export function useAddItem() {
  const refresh = useRefreshMine();
  const refreshForThumbnail = useRefreshMineForThumbnail();
  return useSWRMutation('add-item', async (_, { arg }: { arg: ItemRequest }) => {
    const { data } = await client.POST('/api/wishlists/mine/items', { body: arg });
    await refresh();
    refreshForThumbnail(data);
  }, options);
}

export function useEditItem() {
  const refresh = useRefreshMine();
  const refreshForThumbnail = useRefreshMineForThumbnail();
  return useSWRMutation('edit-item', async (_, { arg }: { arg: { itemId: string; item: ItemRequest } }) => {
    const { itemId, item } = arg;
    const { data } = await client.PUT('/api/wishlists/mine/items/{itemId}', {
      params: { path: { itemId } },
      body: item,
    });
    await refresh();
    // Same-link edits keep their thumbnail, so in practice only a new link triggers this.
    refreshForThumbnail(data);
  }, options);
}

/** Adds many items at once. All or nothing: a failed import adds no items. */
export function useImportItems() {
  const refresh = useRefreshMine();
  const refreshForThumbnail = useRefreshMineForThumbnail();
  return useSWRMutation('import-items', async (_, { arg: items }: { arg: ItemRequest[] }) => {
    const { data } = await client.POST('/api/wishlists/mine/items/import', { body: { items } });
    await refresh();
    refreshForThumbnail(...(data?.added ?? []));
    return data;
  }, options);
}

export function useRemoveItem() {
  const refresh = useRefreshMine();
  return useSWRMutation('remove-item', async (_, { arg: itemId }: { arg: string }) => {
    await client.DELETE('/api/wishlists/mine/items/{itemId}', { params: { path: { itemId } } });
    await refresh();
  }, options);
}

/** Saves the owner's order: item ids, top first. */
export function useReorderItems() {
  const mutate = useMutate();
  return useSWRMutation('reorder-items', async (_, { arg: itemIds }: { arg: string[] }) => {
    await client.PUT('/api/wishlists/mine/order', { body: { itemIds } });
    await mutate(['/api/wishlists/mine']);
  }, options);
}

export function useRenameWishlist() {
  const refresh = useRefreshMine();
  return useSWRMutation('rename-wishlist', async (_, { arg }: { arg: string | null }) => {
    await client.PUT('/api/wishlists/mine', { body: { name: arg } });
    await refresh();
  }, options);
}

/** Saves the wishlist theme gift-givers see on my wishlist, or clears it with null. */
export function useSetWishlistTheme() {
  const mutate = useMutate();
  return useSWRMutation('set-wishlist-theme', async (_, { arg }: { arg: string | null }) => {
    const { data } = await client.PUT('/api/wishlists/mine/theme', { body: { themeId: arg } });
    if (!data) return;
    // Passing data keeps the list on screen, so SWR doesn't swap my appearance back in while it refetches.
    await Promise.all([mutate(['/api/wishlists/mine'], data), mutate(['/api/members'])]);
  }, options);
}

/** Refreshes someone else's list after a change to a write-in, and again once the server has had time to find a new link's thumbnail. */
function useRefreshWriteIns(wishlistId: string) {
  const refresh = useRefreshMarks(wishlistId);
  return async (link?: string | null) => {
    await refresh();
    if (link) setTimeout(() => void refresh(), thumbnailLookupMs);
  };
}

/** Writes in an item on someone else's list. With `gettingIt`, also marks my copy bought. */
export function useAddWriteIn(wishlistId: string) {
  const refresh = useRefreshWriteIns(wishlistId);
  return useSWRMutation(['add-write-in', wishlistId], async (_, { arg }: { arg: WriteInRequest }) => {
    await client.POST('/api/wishlists/{id}/write-ins', { params: { path: { id: wishlistId } }, body: arg });
    await refresh(arg.link);
  }, options);
}

export function useEditWriteIn(wishlistId: string) {
  const refresh = useRefreshWriteIns(wishlistId);
  return useSWRMutation(
    ['edit-write-in', wishlistId],
    async (_, { arg }: { arg: { itemId: string; item: WriteInRequest } }) => {
      await client.PUT('/api/wishlists/{id}/write-ins/{itemId}', {
        params: { path: { id: wishlistId, itemId: arg.itemId } },
        body: arg.item,
      });
      await refresh(arg.item.link);
    },
    options,
  );
}

export function useRemoveWriteIn(wishlistId: string) {
  const refresh = useRefreshWriteIns(wishlistId);
  return useSWRMutation(['remove-write-in', wishlistId], async (_, { arg: itemId }: { arg: string }) => {
    await client.DELETE('/api/wishlists/{id}/write-ins/{itemId}', { params: { path: { id: wishlistId, itemId } } });
    await refresh();
  }, options);
}

/** What a gift-giver does to an item's copies. */
export type GiftAction =
  | { kind: 'mark' }
  | { kind: 'unmark'; copy: number }
  | { kind: 'start'; fromMine: boolean; copy?: number }
  | { kind: 'chipIn' | 'leave'; groupGiftId: string }
  | { kind: 'share'; groupGiftId: string; share: number | null }
  | { kind: 'buyingNote'; note: string | null; groupGiftId: string | null; copy: number };

/**
 * Marks a copy bought, unmarks it, starts or opens a group gift, chips in on one, leaves one, sets my share in one,
 * or sets the buying note on a copy I'm on.
 */
export function useGiftAction(wishlistId: string, itemId: string) {
  const refresh = useRefreshMarks(wishlistId);
  return useSWRMutation(['gift-action', itemId], async (_, { arg }: { arg: GiftAction }) => {
    const path = { id: wishlistId, itemId };
    try {
      switch (arg.kind) {
        case 'mark':
          await client.PUT('/api/wishlists/{id}/items/{itemId}/bought', { params: { path } });
          break;
        case 'unmark':
          await client.DELETE('/api/wishlists/{id}/items/{itemId}/bought', {
            params: { path, query: { copy: arg.copy } },
          });
          break;
        case 'start':
          await client.POST('/api/wishlists/{id}/items/{itemId}/group-gifts', {
            params: { path },
            body: { fromMine: arg.fromMine, copy: arg.copy ?? 0 },
          });
          break;
        case 'chipIn':
        case 'leave': {
          const call = arg.kind === 'chipIn' ? client.PUT : client.DELETE;
          await call('/api/wishlists/{id}/items/{itemId}/group-gifts/{groupGiftId}', {
            params: { path: { ...path, groupGiftId: arg.groupGiftId } },
          });
          break;
        }
        case 'share':
          await client.PUT('/api/wishlists/{id}/items/{itemId}/group-gifts/{groupGiftId}/share', {
            params: { path: { ...path, groupGiftId: arg.groupGiftId } },
            body: { share: arg.share },
          });
          break;
        case 'buyingNote':
          if (arg.groupGiftId) {
            await client.PUT('/api/wishlists/{id}/items/{itemId}/group-gifts/{groupGiftId}/buying-note', {
              params: { path: { ...path, groupGiftId: arg.groupGiftId } },
              body: { note: arg.note, copy: 0 },
            });
          } else {
            await client.PUT('/api/wishlists/{id}/items/{itemId}/bought/buying-note', {
              params: { path },
              body: { note: arg.note, copy: arg.copy },
            });
          }
      }
    } finally {
      // Refresh even on a conflict, so the list shows who took the copy first.
      await refresh();
    }
  }, options);
}

export function useSignOut() {
  const { mutate } = useSWRConfig();
  return useSWRMutation('sign-out', async () => {
    const response = await fetch('/auth/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Couldn’t sign you out. Try again.');
    await mutate(() => true, undefined, { revalidate: false });
    forgetAppearance();
    window.location.assign('/');
  }, options);
}

/** Saves the appearance on my account, so it follows me to every phone, then shows it. */
export function useSetAppearance() {
  const mutate = useMutate();
  return useSWRMutation('set-appearance', async (_, { arg }: { arg: Appearance }) => {
    const { data } = await client.PUT('/api/me/appearance', { body: arg });
    if (!data) return;
    rememberAppearance(data.appearance);
    // Passing data keeps the signed-in member in place; without it SWR would drop them and reload every screen.
    // The refetch that follows also refreshes the saved copy's appearance.
    await mutate(['/api/me'], data);
  }, options);
}

/** Saves the name other members see, or clears it with null to bring back my Google name. */
export function useSetDisplayName() {
  const mutate = useMutate();
  return useSWRMutation('set-display-name', async (_, { arg: name }: { arg: string | null }) => {
    const { data } = await client.PUT('/api/me/display-name', { body: { name } });
    if (!data) return;
    // Passing data keeps the signed-in member in place, as in useSetAppearance.
    await Promise.all([mutate(['/api/me'], data), mutate(['/api/members'])]);
  }, options);
}

/** Turns Surprise me on or off, then reloads every wishlist and my purchases so the screens hide the names or bring them back. */
export function useSetSurpriseMe() {
  const mutate = useMutate();
  return useSWRMutation('set-surprise-me', async (_, { arg: on }: { arg: boolean }) => {
    const { data } = await client.PUT('/api/me/surprise-me', { body: { on } });
    if (!data) return;
    // Passing data keeps the signed-in member in place, as in useSetAppearance.
    await Promise.all([mutate(['/api/me'], data), mutate(['/api/wishlists/{id}']), mutate(['/api/purchases/mine'])]);
  }, options);
}
