import { describe, expect, it } from 'vitest';
import { gridDp, widgetType, type EntityState } from '@mosaic-home/ha-widgets';
import type { PlacedWidget } from '@mosaic-home/capacitor-ha-widgets';
import { CORNERS, DEFAULT_THEME, cornerRadius, lookOf, previewStyle, widgetTheme } from '../src/state/themes.ts';
import { gridFromPlaced } from '../src/state/launcher.ts';
import { lengthUnit, unitsOf } from '../src/state/home.ts';
import { entityChoices } from '../src/ui/EntityPicker.tsx';
import { sampleConfig } from '../src/ui/Gallery.tsx';

function state(entity_id: string, value: string, attributes: Record<string, unknown> = {}): EntityState {
  return { entity_id, state: value, attributes };
}

const states: Record<string, EntityState> = Object.fromEntries(
  [
    state('light.porch', 'off', { friendly_name: 'Porch' }),
    state('light.desk', 'on', { friendly_name: 'Desk' }),
    state('light.broken', 'unavailable', { friendly_name: 'Attic' }),
    state('climate.hall', 'heat', { friendly_name: 'Hall' }),
    state('sensor.outside', '12', { friendly_name: 'Outside' }),
  ].map((s) => [s.entity_id, s]),
);

describe('widget themes', () => {
  it('pairs Daylight and Midnight when following the phone', () => {
    const theme = widgetTheme('system', 'default', 'medium', 1);
    expect(theme.mode).toBe('system');
    expect(theme.light.surface).not.toBe(theme.dark.surface);
    expect(lookOf(theme)).toEqual({ look: 'system', accent: 'default' });
  });

  it('keeps a chosen theme and accent, and reads them back', () => {
    const theme = widgetTheme('daylight', 'teal', 'round', 0.6);
    expect(theme).toMatchObject({ mode: 'light', corners: 'round', opacity: 0.6, themeId: 'daylight:teal' });
    expect(lookOf(theme)).toEqual({ look: 'daylight', accent: 'teal' });
    expect(widgetTheme('daylight', 'teal', 'round', 0.6).light.accent).not.toBe(widgetTheme('daylight', 'default', 'round', 0.6).light.accent);
  });

  it('draws previews in the theme, and in the default colours when a theme has none', () => {
    const style = previewStyle(widgetTheme('midnight', 'default', 'sharp', 0.5), true);
    expect(style['--mh-radius-xl']).toBe('0px');
    expect(style['--mh-surface-solid']).toMatch(/80$/);
    const bare = previewStyle({ mode: 'system', corners: 'medium', opacity: 1 } as unknown as typeof DEFAULT_THEME, false);
    expect(bare['--mh-surface']).toBe(DEFAULT_THEME.light.surface);
  });

  it('falls back to following the phone for a theme it does not know', () => {
    expect(lookOf({ ...DEFAULT_THEME, themeId: 'retro:lime' })).toEqual({ look: 'system', accent: 'lime' });
    expect(lookOf(null)).toEqual({ look: 'system', accent: 'default' });
  });
});

describe('corners and sizes like the phone’s', () => {
  const tablet = { cornerRadius: 17, innerRadius: 9 };

  it('follows the launcher’s corners by default, and keeps the fixed ones', () => {
    expect(DEFAULT_THEME.corners).toBe('system');
    expect(cornerRadius('system', tablet)).toBe(17);
    expect(cornerRadius('medium', tablet)).toBe(20);
    expect(CORNERS.map((c) => c.value)).toEqual(['system', 'sharp', 'small', 'medium', 'round']);
    const style = previewStyle(widgetTheme('system', 'default', 'system', 1), false, tablet);
    expect(style['--mh-radius-xl']).toBe('17px');
    expect(style['--mhw-badge-radius']).toBe('9px');
    expect(previewStyle(widgetTheme('system', 'default', 'round', 1), false, tablet)['--mhw-badge-radius']).toBe('50%');
  });

  it('draws "Match phone" in the phone’s palette, keeping the status colours and the other looks’ own', () => {
    const phone = { ...tablet, palette: { light: { surface: '#f6fbf3', accent: '#3a6a1f', danger: '#000000' }, dark: { surface: '#1a1c19', accent: '#a0d57f' } } };
    const match = widgetTheme('system', 'default', 'system', 1);
    expect(match.dynamic).toBe(true);
    expect(DEFAULT_THEME.dynamic).toBe(true);
    const light = previewStyle(match, false, phone);
    expect(light['--mh-surface']).toBe('#f6fbf3');
    expect(light['--mh-accent']).toBe('#3a6a1f');
    expect(light['--mh-danger']).toBe(match.light.danger);
    expect(previewStyle(match, true, phone)['--mh-accent']).toBe('#a0d57f');
    // Without the phone's palette (Android 11 and older, or the web) it stays Daylight and Midnight.
    expect(previewStyle(match, false, tablet)['--mh-accent']).toBe(match.light.accent);
    const midnight = widgetTheme('midnight', 'default', 'system', 1);
    expect(midnight.dynamic).toBeUndefined();
    expect(previewStyle(midnight, true, phone)['--mh-accent']).toBe(midnight.dark.accent);
  });

  it('works out the launcher’s grid from placed widgets, at their types’ usual sizes', () => {
    const placed = (type: string, width: number, height: number): PlacedWidget => ({ widgetId: 1, type, config: null, theme: null, view: null, updatedAt: 0, width, height });
    // Switch is 1×1, light 2×1, thermostat 2×2, weather 4×2 by default.
    const grid = gridFromPlaced([placed('switch', 82, 160), placed('light', 181, 160), placed('thermostat', 181, 336), placed('weather', 378, 336)]);
    expect(gridDp({ width: 2, height: 2 }, grid)).toEqual({ width: 181, height: 336 });
    expect(gridFromPlaced([])).toBeNull();
    expect(gridFromPlaced([placed('switch', 0, 0)])).toBeNull();
  });
});

describe('units', () => {
  const config = (unit_system?: Record<string, string>) => ({ unit_system }) as unknown as Parameters<typeof unitsOf>[0];

  it('passes on Home Assistant’s units, and leaves the length out until it is known', () => {
    expect(unitsOf(config({ temperature: '°F', length: 'mi' }))).toEqual({ temperatureUnit: '°F', lengthUnit: 'mi' });
    expect(unitsOf(config({ temperature: '°C', length: 'km' }))).toEqual({ temperatureUnit: '°C', lengthUnit: 'km' });
    expect(unitsOf(null)).toEqual({ temperatureUnit: '°C' });
    expect(lengthUnit(config())).toBeUndefined();
  });
});

describe('entity choices', () => {
  it('keeps the domains a widget takes, sorted by area then name', () => {
    const lights = entityChoices(states, { 'light.porch': 'Garden' }, ['light']).map((s) => s.entity_id);
    expect(lights).toEqual(['light.porch', 'light.broken', 'light.desk']);
    expect(entityChoices(states, {}, []).length).toBe(5);
  });
});

describe('starting configs', () => {
  it('starts from the first working entity that fits', () => {
    expect(sampleConfig(widgetType('light')!, states, {}).entities).toEqual(['light.desk']);
    expect(sampleConfig(widgetType('thermostat')!, states, {}).entities).toEqual(['climate.hall']);
  });

  it('starts the Location widget with one person whose place is known', () => {
    const people = Object.fromEntries(
      [state('person.ada', 'unknown', { friendly_name: 'Ada' }), state('person.ben', 'not_home', { friendly_name: 'Ben' }), state('person.cleo', 'home', { friendly_name: 'Cleo' })].map((s) => [s.entity_id, s]),
    );
    expect(sampleConfig(widgetType('location')!, people, {}).entities).toEqual(['person.ben']);
    expect(sampleConfig(widgetType('location')!, { 'person.ada': people['person.ada']! }, {}).entities).toEqual(['person.ada']);
    expect(sampleConfig(widgetType('location')!, states, {}).entities).toEqual([]);
  });

  it('needs no entity for the summary widgets, and gives the assistant a question', () => {
    expect(sampleConfig(widgetType('lights-on')!, states, {}).entities).toEqual([]);
    expect(sampleConfig(widgetType('assist')!, states, {}).options.prompt).toBe('Which lights are on?');
  });
});
