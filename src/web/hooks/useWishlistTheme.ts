import { useEffect } from 'react';
import { applyWishlistTheme } from '../appearance/applyAppearance';

/** Shows a wishlist theme while the calling screen is open, and reapplies the viewer's appearance when it closes. */
export function useWishlistTheme(themeId: string | null | undefined) {
  useEffect(() => {
    applyWishlistTheme(themeId ?? null);
    return () => applyWishlistTheme(null);
  }, [themeId]);
}
