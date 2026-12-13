import { z } from 'zod';
import type { Appearance } from '../api';
import { resolve } from './appearance';

const storageKey = 'wishlists.appearance';
const phoneDark = window.matchMedia('(prefers-color-scheme: dark)');
let current: Appearance | null = null;

/** Sets the app's color variables, color scheme and status bar color from an appearance. */
export function applyAppearance(appearance: Appearance | null) {
  current = appearance;
  const { scheme, variant } = resolve(appearance, phoneDark.matches);
  const root = document.documentElement.style;
  for (const [name, value] of Object.entries(variant.colors)) root.setProperty(`--wl-${name}`, value);
  root.colorScheme = scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', variant.bar);
}

/** Applies and keeps the appearance on this phone, so the next launch opens in it straight away. */
export function rememberAppearance(appearance: Appearance | null) {
  applyAppearance(appearance);
  try {
    if (appearance) localStorage.setItem(storageKey, JSON.stringify(appearance));
    else localStorage.removeItem(storageKey);
  } catch {
    // Private browsing can refuse storage; the server's value still applies once it loads.
  }
}

/** Drops the phone's remembered appearance, so the next person on a shared phone starts from the default. */
export function forgetAppearance() {
  rememberAppearance(null);
}

const rememberedSchema = z.object({ themeId: z.string(), mode: z.string() }).nullable().catch(null);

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
  phoneDark.addEventListener('change', () => applyAppearance(current));
}
