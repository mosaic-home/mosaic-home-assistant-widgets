import { ACCENT_NAMES, homeColors, themeById, withAccent, type AccentName, type Theme } from '@mosaic-home/design-system/tokens';
import type { WidgetPalette, WidgetTheme } from '@mosaic-home/capacitor-ha-widgets';

/** The looks a widget can have: one of the design system's themes, or following the phone. */
export const LOOKS = [
  { id: 'system', label: 'Match phone' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'daylight', label: 'Daylight' },
  { id: 'nightstand', label: 'Nightstand' },
  { id: 'contrast', label: 'High contrast' },
] as const;

export type LookId = (typeof LOOKS)[number]['id'];

export const ACCENTS: readonly ('default' | AccentName)[] = ['default', ...ACCENT_NAMES];

export const CORNERS: readonly { value: WidgetTheme['corners']; label: string }[] = [
  { value: 'sharp', label: 'Sharp' },
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'round', label: 'Round' },
];

/** A design-system theme's colours for a widget. */
export function paletteOf(theme: Theme): WidgetPalette {
  const p = theme.palette;
  const home = homeColors(theme);
  return {
    surface: p.surface,
    raised: p.surfaceRaised,
    text: p.text,
    muted: p.textMuted,
    faint: p.textFaint,
    accent: p.accent,
    onAccent: p.onAccent,
    success: p.success,
    warning: p.warning,
    danger: p.danger,
    info: p.info,
    heat: home.heat,
    cool: home.cool,
    lightOn: home.lightOn,
  };
}

function theme(id: string, accent: 'default' | AccentName): Theme {
  return withAccent(themeById(id) ?? themeById('midnight')!, accent);
}

/** The widget theme for a look and accent: "system" pairs Daylight and Midnight. */
export function widgetTheme(look: LookId, accent: 'default' | AccentName, corners: WidgetTheme['corners'], opacity: number): WidgetTheme {
  if (look === 'system') {
    return { mode: 'system', light: paletteOf(theme('daylight', accent)), dark: paletteOf(theme('midnight', accent)), corners, opacity, themeId: `system:${accent}` };
  }
  const chosen = theme(look, accent);
  const palette = paletteOf(chosen);
  return { mode: chosen.dark ? 'dark' : 'light', light: palette, dark: palette, corners, opacity, themeId: `${look}:${accent}` };
}

export const DEFAULT_THEME = widgetTheme('system', 'default', 'medium', 1);

/** The look and accent a saved theme was made from. */
export function lookOf(saved: WidgetTheme | null | undefined): { look: LookId; accent: 'default' | AccentName } {
  const [look, accent] = (saved?.themeId ?? 'system:default').split(':');
  return {
    look: (LOOKS.some((l) => l.id === look) ? look : 'system') as LookId,
    accent: (ACCENTS.includes(accent as AccentName) ? accent : 'default') as 'default' | AccentName,
  };
}

/** CSS variables that draw a React widget preview in a widget theme's colours. */
export function previewStyle(saved: WidgetTheme, dark: boolean): Record<string, string> {
  // A theme saved without colours (made outside the app) draws in the default ones, as the widget does.
  const fallback = dark || saved.mode === 'dark' ? DEFAULT_THEME.dark : DEFAULT_THEME.light;
  const p = (saved.mode === 'system' ? (dark ? saved.dark : saved.light) : saved.light) ?? fallback;
  const radius = { sharp: '0px', small: '8px', medium: '20px', round: '32px' }[saved.corners] ?? '20px';
  const opacity = typeof saved.opacity === 'number' ? saved.opacity : 1;
  const alpha = Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0');
  return {
    '--mh-surface-solid': `${p.surface}${alpha}`,
    '--mh-surface': p.surface,
    '--mh-surface-raised': p.raised,
    '--mh-text': p.text,
    '--mh-heading': p.text,
    '--mh-text-muted': p.muted,
    '--mh-text-faint': p.faint,
    '--mh-accent': p.accent,
    '--mh-on-accent': p.onAccent,
    '--mh-success': p.success,
    '--mh-warning': p.warning,
    '--mh-danger': p.danger,
    '--mh-info': p.info,
    '--mh-home-heat': p.heat,
    '--mh-home-cool': p.cool,
    '--mh-home-light-on': p.lightOn,
    '--mh-radius-xl': radius,
    '--mh-outline': 'transparent',
  };
}
