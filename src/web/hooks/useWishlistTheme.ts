import { useEffect } from 'react';
import { applyWishlistTheme } from '../appearance/applyAppearance';

/** Shows a wishlist theme while the member has the calling screen open, and reapplies their appearance when they leave it. */
export function useWishlistTheme(themeId: string | null | undefined) {
  useEffect(() => {
    applyWishlistTheme(themeId ?? null);
    return () => applyWishlistTheme(null);
  }, [themeId]);
}
