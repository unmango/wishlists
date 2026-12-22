import { z } from 'zod';
import type { Appearance } from '../api';
import { resolve } from './appearance';

const storageKey = 'wishlists.appearance';
const phoneDark = window.matchMedia('(prefers-color-scheme: dark)');
let current: Appearance | null = null;
let wishlistThemeId: string | null = null;

function apply() {
  const { scheme, version } = resolve(current, phoneDark.matches, wishlistThemeId);
  const root = document.documentElement.style;
  for (const [name, value] of Object.entries(version.colors)) root.setProperty(`--wl-${name}`, value);
  root.colorScheme = scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', version.bar);
}

/** Sets the app's color variables, color scheme and status bar color from the viewer's appearance. */
export function applyAppearance(appearance: Appearance | null) {
  current = appearance;
  apply();
}

/**
 * Shows the owner's wishlist theme over the viewer's appearance while a wishlist screen is open; null reapplies the
 * viewer's appearance. The phone never remembers a wishlist theme: only `rememberAppearance` stores anything.
 */
export function applyWishlistTheme(themeId: string | null) {
  wishlistThemeId = themeId;
  apply();
}

/** Applies and keeps the appearance on this phone, so the app shows it straight away on the next launch. */
export function rememberAppearance(appearance: Appearance | null) {
  applyAppearance(appearance);
  try {
    if (appearance) localStorage.setItem(storageKey, JSON.stringify(appearance));
    else localStorage.removeItem(storageKey);
  } catch {
    // Private browsing can refuse storage; the app still applies the server's value once it loads it.
  }
}

/** Drops the phone's remembered appearance, so the sign-in screen shows the default theme to the next person. */
export function forgetAppearance() {
  rememberAppearance(null);
}

const rememberedSchema = z.object({ themeId: z.string(), mode: z.enum(['phone', 'light', 'dark']) }).nullable().catch(
  null,
);

function remembered(): Appearance | null {
  try {
    return rememberedSchema.parse(JSON.parse(localStorage.getItem(storageKey) ?? 'null'));
  } catch {
    return null;
  }
}

/** Applies the remembered appearance before the first render, and reapplies it whenever the phone switches light or dark. */
export function startAppearance() {
  applyAppearance(remembered());
  phoneDark.addEventListener('change', apply);
}
