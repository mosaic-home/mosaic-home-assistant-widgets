import { ACCENT_NAMES, homeColors, themeById, withAccent, type AccentName, type Theme } from '@mosaic-home/design-system/tokens';
import type { WidgetPalette, WidgetTheme } from '@mosaic-home/capacitor-ha-widgets';

/** The looks a widget can have: the phone's own colours (the default), or one of the design system's themes. */
export const LOOKS = [
  { id: 'system', label: 'Match phone' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'daylight', label: 'Daylight' },
  { id: 'nightstand', label: 'Nightstand' },
  { id: 'contrast', label: 'High contrast' },
] as const;

export type LookId = (typeof LOOKS)[number]['id'];

export const ACCENTS: readonly ('default' | AccentName)[] = ['default', ...ACCENT_NAMES];

/** Corner choices: the launcher's own radius first (the default), then fixed ones. */
export const CORNERS: readonly { value: WidgetTheme['corners']; label: string }[] = [
  { value: 'system', label: 'Phone' },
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

/**
 * The widget theme for a look and accent. "system" follows the phone: its palette on Android 12+ (Material
 * You), with Daylight and Midnight for the status, heating and cooling colours and for older phones.
 */
export function widgetTheme(look: LookId, accent: 'default' | AccentName, corners: WidgetTheme['corners'], opacity: number): WidgetTheme {
  if (look === 'system') {
    return { mode: 'system', light: paletteOf(theme('daylight', accent)), dark: paletteOf(theme('midnight', accent)), corners, opacity, themeId: `system:${accent}`, dynamic: true };
  }
  const chosen = theme(look, accent);
  const palette = paletteOf(chosen);
  return { mode: chosen.dark ? 'dark' : 'light', light: palette, dark: palette, corners, opacity, themeId: `${look}:${accent}` };
}

export const DEFAULT_THEME = widgetTheme('system', 'default', 'system', 1);

/** The look and accent a saved theme was made from. */
export function lookOf(saved: WidgetTheme | null | undefined): { look: LookId; accent: 'default' | AccentName } {
  const [look, accent] = (saved?.themeId ?? 'system:default').split(':');
  return {
    look: (LOOKS.some((l) => l.id === look) ? look : 'system') as LookId,
    accent: (ACCENTS.includes(accent as AccentName) ? accent : 'default') as 'default' | AccentName,
  };
}

/** The launcher's corners and palette, for previews (Material's default corners until the phone reports its own). */
export interface LauncherCorners {
  cornerRadius: number;
  innerRadius: number;
  /** Android 12+: the phone's palette, for "Match phone" widgets. */
  palette?: { light: Partial<WidgetPalette>; dark: Partial<WidgetPalette> } | undefined;
}

/** A widget's corner radius in dp, as the home screen draws it. */
export function cornerRadius(corners: WidgetTheme['corners'] | undefined, launcher: LauncherCorners): number {
  switch (corners) {
    case 'sharp':
      return 0;
    case 'small':
      return 8;
    case 'medium':
      return 20;
    case 'round':
      return 32;
    default:
      return launcher.cornerRadius;
  }
}

/** CSS variables that draw a React widget preview in a widget theme's colours and corners. */
export function previewStyle(saved: WidgetTheme, dark: boolean, launcher: LauncherCorners = { cornerRadius: 16, innerRadius: 8 }): Record<string, string> {
  // A theme saved without colours (made outside the app) draws in the default ones, as the widget does.
  const fallback = dark || saved.mode === 'dark' ? DEFAULT_THEME.dark : DEFAULT_THEME.light;
  const own = (saved.mode === 'system' ? (dark ? saved.dark : saved.light) : saved.light) ?? fallback;
  // The phone's palette replaces the theme's colours, all but the status ones, as on the home screen.
  const phone = saved.dynamic ? launcher.palette?.[dark ? 'dark' : 'light'] : undefined;
  const p: WidgetPalette = phone ? { ...own, ...phone, success: own.success, warning: own.warning, danger: own.danger, info: own.info, heat: own.heat, cool: own.cool } : own;
  const radius = `${cornerRadius(saved.corners, launcher)}px`;
  // The icon's tile: round with round corners, nearly square with sharp ones, else the launcher's inner radius.
  const badge = saved.corners === 'round' ? '50%' : saved.corners === 'sharp' ? '12%' : saved.corners === 'system' || !saved.corners ? `${launcher.innerRadius}px` : '32%';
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
    '--mhw-badge-radius': badge,
    '--mh-outline': 'transparent',
  };
}
