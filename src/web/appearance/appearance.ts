import type { Appearance } from '../api';

/** The app's color variables, named without their `--wl-` prefix. */
type Colors = Record<
  | 'ground'
  | 'card'
  | 'ink'
  | 'muted'
  | 'soft'
  | 'faint'
  | 'line'
  | 'field'
  | 'chip'
  | 'primary'
  | 'primary-hover'
  | 'on-primary'
  | 'hero'
  | 'hero-muted'
  | 'accent'
  | 'accent-soft'
  | 'danger',
  string
>;

/** A theme's light or dark version. `bar` colors the phone's status bar through the theme-color meta tag. */
export type Version = { colors: Colors; bar: string };

export type Theme = { id: string; name: string; light: Version; dark: Version };

export type Scheme = 'light' | 'dark';

const indigo: Theme = {
  id: 'indigo',
  name: 'Indigo',
  light: {
    bar: '#2b2d6e',
    colors: {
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
    },
  },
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

/** Every theme a member can pick, the default first. */
export const themes: readonly Theme[] = [indigo];
export const defaultTheme = indigo;

export const modes = [
  { mode: 'phone', label: 'Follow phone' },
  { mode: 'light', label: 'Always light' },
  { mode: 'dark', label: 'Always dark' },
] as const;

/** The catalog theme with this id, or the default theme for an unknown or missing id. */
export const themeFor = (id: string | undefined) => themes.find(x => x.id === id) ?? defaultTheme;

/**
 * The theme and version to show for an appearance, given whether the phone is in dark mode. Without an appearance,
 * or with an unknown mode, the phone's setting picks light or dark.
 */
export function resolve(appearance: Appearance | null | undefined, phoneDark: boolean) {
  const theme = themeFor(appearance?.themeId);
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
