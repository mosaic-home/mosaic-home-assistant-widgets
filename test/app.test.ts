import { describe, expect, it } from 'vitest';
import { widgetType, type EntityState } from '@mosaic-home/ha-widgets';
import { DEFAULT_THEME, lookOf, previewStyle, widgetTheme } from '../src/state/themes.ts';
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
