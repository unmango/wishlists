import { describe, expect, test } from 'bun:test';
import { contrast, defaultTheme, resolve, themes } from './appearance';

describe('resolve', () => {
  const indigo = defaultTheme;

  test.each(
    [
      ['phone', false, 'light'],
      ['phone', true, 'dark'],
      ['light', false, 'light'],
      ['light', true, 'light'],
      ['dark', false, 'dark'],
      ['dark', true, 'dark'],
    ] as const,
  )('mode %s with the phone in dark=%p applies %s', (mode, phoneDark, scheme) => {
    const applied = resolve({ themeId: 'indigo', mode }, phoneDark);
    expect(applied.scheme).toBe(scheme);
    expect(applied.version).toBe(indigo[scheme]);
  });

  test('no appearance follows the phone with the default theme', () => {
    expect(resolve(null, true)).toEqual({ theme: indigo, scheme: 'dark', version: indigo.dark });
    expect(resolve(undefined, false)).toEqual({ theme: indigo, scheme: 'light', version: indigo.light });
  });

  test('an unknown theme id shows the default theme in the chosen mode', () => {
    expect(resolve({ themeId: 'neon', mode: 'dark' }, false)).toEqual({
      theme: indigo,
      scheme: 'dark',
      version: indigo.dark,
    });
  });

  test('an unknown mode follows the phone', () => {
    expect(resolve({ themeId: 'indigo', mode: 'sepia' }, true).scheme).toBe('dark');
  });

  test('indigo is the default theme', () => {
    expect(defaultTheme.id).toBe('indigo');
    expect(themes[0]).toBe(defaultTheme);
  });

  test('a known theme id picks that theme', () => {
    expect(resolve({ themeId: 'forest', mode: 'dark' }, false).theme.name).toBe('Forest');
  });
});

describe('themes', () => {
  test('the catalog lists the approved themes, the default first', () => {
    expect(themes.map(x => x.id)).toEqual(['indigo', 'forest', 'plum', 'ocean', 'sunset', 'slate']);
  });
});

describe('contrast', () => {
  test('black on white is 21:1 and a color on itself is 1:1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#2b2d6e', '#2b2d6e')).toBeCloseTo(1);
  });
});

describe.each(themes.flatMap(t => (['light', 'dark'] as const).map(s => [t.id, s, t[s]] as const)))(
  '%s %s',
  (_, __, { colors }) => {
    test('text reaches 4.5:1 on the background and on cards', () => {
      expect(contrast(colors.ink, colors.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.ink, colors.card)).toBeGreaterThanOrEqual(4.5);
    });

    test.each(['muted', 'soft', 'danger'] as const)('%s text reaches 4.5:1 on the background and on cards', key => {
      expect(contrast(colors[key], colors.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors[key], colors.card)).toBeGreaterThanOrEqual(4.5);
    });

    test('faint icons reach 3:1 on cards', () => {
      expect(contrast(colors.faint, colors.card)).toBeGreaterThanOrEqual(3);
    });

    test('text on buttons and on the hero reaches 4.5:1', () => {
      expect(contrast(colors['on-primary'], colors.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors['hero-muted'], colors.hero)).toBeGreaterThanOrEqual(4.5);
    });

    test('the "really want" color reaches 3:1 on cards', () => {
      expect(contrast(colors.accent, colors.card)).toBeGreaterThanOrEqual(3);
    });
  },
);
