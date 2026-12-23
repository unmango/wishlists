import type { Appearance } from '../api';

/** A theme's light or dark version. `bar` colors the phone's status bar through the theme-color meta tag. */
export type Version = { colors: Colors; bar: string };

/**
 * The app's color variables, named without their `--wl-` prefix. Indigo's light version lists every one. Other themes
 * picked `soft`, `faint` and `field` at indigo's contrast against cards, darkened or lightened their primary for
 * `primary-hover`, and reuse indigo's `danger`.
 */
type Colors = Record<keyof typeof indigoLight, string>;

export type Theme = { id: string; name: string; light: Version; dark: Version };

export type Scheme = 'light' | 'dark';

const indigoLight = {
  'ground': '#f3f3f8',
  'card': '#ffffff',
  'ink': '#1a1b2e',
  'muted': '#5a5c70',
  'soft': '#3d3f52',
  'faint': '#8b8da0',
  'line': '#e2e3ec',
  'field': '#cbccda',
  'chip': '#ececf4',
  'primary': '#2b2d6e',
  'primary-hover': '#1c1d4d',
  'on-primary': '#ffffff',
  'hero': '#2b2d6e',
  'hero-muted': '#d6d7f0',
  'accent': '#d93b30',
  'accent-soft': '#fdedeb',
  'danger': '#8a1f1f',
};

const indigo: Theme = {
  id: 'indigo',
  name: 'Indigo',
  light: { bar: '#2b2d6e', colors: indigoLight },
  dark: {
    bar: '#12131f',
    colors: {
      'ground': '#12131f',
      'card': '#1e2033',
      'ink': '#ececf5',
      'muted': '#a3a5bc',
      'soft': '#c9cadb',
      'faint': '#74768c',
      'line': '#2c2e45',
      'field': '#3a3c56',
      'chip': '#2c2e45',
      'primary': '#8f93ff',
      'primary-hover': '#b8bbff',
      'on-primary': '#12131f',
      'hero': '#1e2033',
      'hero-muted': '#d6d7f0',
      'accent': '#ff6b5e',
      'accent-soft': '#3a1e22',
      'danger': '#ff8a80',
    },
  },
};

const forest: Theme = {
  id: 'forest',
  name: 'Forest',
  light: {
    bar: '#1e5a37',
    colors: {
      'ground': '#f1f5f0',
      'card': '#ffffff',
      'ink': '#15241a',
      'muted': '#536158',
      'soft': '#35443a',
      'faint': '#87908a',
      'line': '#dce5da',
      'field': '#c6d0c5',
      'chip': '#e6eee4',
      'primary': '#1e5a37',
      'primary-hover': '#153f27',
      'on-primary': '#ffffff',
      'hero': '#1e5a37',
      'hero-muted': '#cde3d3',
      'accent': '#c2410c',
      'accent-soft': '#fcebdf',
      'danger': '#8a1f1f',
    },
  },
  dark: {
    bar: '#0e1611',
    colors: {
      'ground': '#0e1611',
      'card': '#19241d',
      'ink': '#e7f0e9',
      'muted': '#9fb0a4',
      'soft': '#c1cfc5',
      'faint': '#6d7b71',
      'line': '#28382d',
      'field': '#324237',
      'chip': '#28382d',
      'primary': '#7ed09a',
      'primary-hover': '#abe0bd',
      'on-primary': '#0e1611',
      'hero': '#19241d',
      'hero-muted': '#cde3d3',
      'accent': '#ff8a4c',
      'accent-soft': '#3a2416',
      'danger': '#ff8a80',
    },
  },
};

const plum: Theme = {
  id: 'plum',
  name: 'Plum',
  light: {
    bar: '#5b2a6e',
    colors: {
      'ground': '#f6f2f7',
      'card': '#ffffff',
      'ink': '#24152b',
      'muted': '#625468',
      'soft': '#4a3b50',
      'faint': '#948b98',
      'line': '#e7deea',
      'field': '#d3cad7',
      'chip': '#efe7f2',
      'primary': '#5b2a6e',
      'primary-hover': '#401d4d',
      'on-primary': '#ffffff',
      'hero': '#5b2a6e',
      'hero-muted': '#e6d3ee',
      'accent': '#c2255c',
      'accent-soft': '#fbe6ee',
      'danger': '#8a1f1f',
    },
  },
  dark: {
    bar: '#160f19',
    colors: {
      'ground': '#160f19',
      'card': '#241a29',
      'ink': '#f1e9f4',
      'muted': '#b3a3ba',
      'soft': '#cfc3d4',
      'faint': '#7d7084',
      'line': '#382a3f',
      'field': '#44364b',
      'chip': '#382a3f',
      'primary': '#d6a4ea',
      'primary-hover': '#e4c4f1',
      'on-primary': '#160f19',
      'hero': '#241a29',
      'hero-muted': '#e6d3ee',
      'accent': '#ff7fa8',
      'accent-soft': '#3d1b29',
      'danger': '#ff8a80',
    },
  },
};

const ocean: Theme = {
  id: 'ocean',
  name: 'Ocean',
  light: {
    bar: '#0b4f6c',
    colors: {
      'ground': '#eff5f8',
      'card': '#ffffff',
      'ink': '#10232d',
      'muted': '#4f626c',
      'soft': '#30434d',
      'faint': '#839098',
      'line': '#d8e4ea',
      'field': '#c2cfd6',
      'chip': '#e3edf2',
      'primary': '#0b4f6c',
      'primary-hover': '#08374c',
      'on-primary': '#ffffff',
      'hero': '#0b4f6c',
      'hero-muted': '#cce3ee',
      'accent': '#d9481c',
      'accent-soft': '#fce9e2',
      'danger': '#8a1f1f',
    },
  },
  dark: {
    bar: '#0b151b',
    colors: {
      'ground': '#0b151b',
      'card': '#15232c',
      'ink': '#e6f1f6',
      'muted': '#9bb0bb',
      'soft': '#bdced6',
      'faint': '#687a85',
      'line': '#233743',
      'field': '#2c414c',
      'chip': '#233743',
      'primary': '#6cc4e8',
      'primary-hover': '#9fd9f0',
      'on-primary': '#0b151b',
      'hero': '#15232c',
      'hero-muted': '#cce3ee',
      'accent': '#ff8a65',
      'accent-soft': '#3a2219',
      'danger': '#ff8a80',
    },
  },
};

const sunset: Theme = {
  id: 'sunset',
  name: 'Sunset',
  light: {
    bar: '#9a3412',
    colors: {
      'ground': '#fbf4ee',
      'card': '#ffffff',
      'ink': '#2a1810',
      'muted': '#6a564b',
      'soft': '#503c33',
      'faint': '#998c84',
      'line': '#eee0d5',
      'field': '#d9cabf',
      'chip': '#f5e9df',
      'primary': '#9a3412',
      'primary-hover': '#6c240d',
      'on-primary': '#ffffff',
      'hero': '#9a3412',
      'hero-muted': '#f7d9c8',
      'accent': '#be185d',
      'accent-soft': '#fbe4ee',
      'danger': '#8a1f1f',
    },
  },
  dark: {
    bar: '#1a110c',
    colors: {
      'ground': '#1a110c',
      'card': '#281c15',
      'ink': '#f7ece4',
      'muted': '#bfa899',
      'soft': '#d7c5b9',
      'faint': '#847266',
      'line': '#3d2c22',
      'field': '#4a382e',
      'chip': '#3d2c22',
      'primary': '#fdba8c',
      'primary-hover': '#fed2b4',
      'on-primary': '#1a110c',
      'hero': '#281c15',
      'hero-muted': '#f7d9c8',
      'accent': '#f472b6',
      'accent-soft': '#3d1a2a',
      'danger': '#ff8a80',
    },
  },
};

const slate: Theme = {
  id: 'slate',
  name: 'Slate',
  light: {
    bar: '#334155',
    colors: {
      'ground': '#f3f4f6',
      'card': '#ffffff',
      'ink': '#111827',
      'muted': '#4b5563',
      'soft': '#38414f',
      'faint': '#888f98',
      'line': '#e1e4e8',
      'field': '#c9cdd3',
      'chip': '#eaecef',
      'primary': '#334155',
      'primary-hover': '#242e3c',
      'on-primary': '#ffffff',
      'hero': '#334155',
      'hero-muted': '#d5dbe3',
      'accent': '#dc2626',
      'accent-soft': '#fde8e8',
      'danger': '#8a1f1f',
    },
  },
  dark: {
    bar: '#0f1115',
    colors: {
      'ground': '#0f1115',
      'card': '#1b1f26',
      'ink': '#eceef1',
      'muted': '#a3aab5',
      'soft': '#c4c9d0',
      'faint': '#70767f',
      'line': '#2b313b',
      'field': '#363c47',
      'chip': '#2b313b',
      'primary': '#a5b4cc',
      'primary-hover': '#c5cede',
      'on-primary': '#0f1115',
      'hero': '#1b1f26',
      'hero-muted': '#d5dbe3',
      'accent': '#f87171',
      'accent-soft': '#3b1d1d',
      'danger': '#ff8a80',
    },
  },
};

/** Every theme a member can pick, the default first. */
export const themes: readonly Theme[] = [indigo, forest, plum, ocean, sunset, slate];
export const defaultTheme = indigo;

export const modes = [
  { mode: 'phone', label: 'Follow phone' },
  { mode: 'light', label: 'Always light' },
  { mode: 'dark', label: 'Always dark' },
] as const;

/** The catalog theme with this id, or the default theme for an unknown or missing id. */
export const themeFor = (id: string | undefined) => themes.find(x => x.id === id) ?? defaultTheme;

/** The catalog theme for a wishlist theme id, or undefined for an unset or unknown id. */
export const wishlistTheme = (id: string | null | undefined) => themes.find(x => x.id === id);

/**
 * The theme and version a screen shows the viewer, given whether the phone is in dark mode and, on a wishlist screen,
 * the owner's wishlist theme. A wishlist theme the catalog knows replaces the viewer's theme; light or dark always
 * comes from the viewer. Without an appearance, or with an unknown mode, the phone's setting picks light or dark.
 */
export function resolve(
  appearance: Appearance | null | undefined,
  phoneDark: boolean,
  wishlistThemeId?: string | null,
) {
  const theme = wishlistTheme(wishlistThemeId) ?? themeFor(appearance?.themeId);
  const mode = appearance?.mode;
  const scheme: Scheme = mode === 'light' || mode === 'dark' ? mode : phoneDark ? 'dark' : 'light';
  return { theme, scheme, version: theme[scheme] };
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio of two `#rrggbb` colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mixes `share` of `a` into `b` per sRGB channel, like CSS `color-mix(in srgb, a share, b)`. */
function mix(a: string, b: string, share: number): string {
  return '#' + [1, 3, 5].map(i => {
    const [ca, cb] = [a, b].map(x => parseInt(x.slice(i, i + 2), 16));
    return Math.round(ca! * share + cb! * (1 - share)).toString(16).padStart(2, '0');
  }).join('');
}

/**
 * The colors of a Family card's fade for a themed wishlist: the owner's primary, in the viewer's light or dark version,
 * mixed 28% into the viewer's card at the left edge (`from`), down to the viewer's plain card (`to`).
 */
export function cardFade(viewer: Theme, scheme: Scheme, owner: Theme) {
  const card = viewer[scheme].colors.card;
  return { from: mix(owner[scheme].colors.primary, card, 0.28), to: card };
}

/**
 * The CSS background of a Family card for a wishlist with this theme id, or undefined for a wishlist without a theme the
 * catalog knows. `light-dark()` picks the fade for the color scheme the app applied to the page.
 */
export function cardFadeBackground(viewer: Theme, wishlistThemeId: string | null) {
  const owner = wishlistTheme(wishlistThemeId);
  if (!owner) return undefined;
  const [light, dark] = [cardFade(viewer, 'light', owner), cardFade(viewer, 'dark', owner)];
  return `linear-gradient(to right, light-dark(${light.from}, ${dark.from}), light-dark(${light.to}, ${dark.to}) 55%)`;
}
