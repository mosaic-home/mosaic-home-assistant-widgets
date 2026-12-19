import { useMemo } from 'react';
import { Alert, IconButton, PageHeader } from '@mosaic-home/design-system/react';
import { WIDGET_TYPES, newConfig, widgetType, type WidgetConfig, type WidgetType } from '@mosaic-home/ha-widgets';
import type { PlacedWidget, WidgetTheme } from '@mosaic-home/capacitor-ha-widgets';
import type { Home } from '../state/home.ts';
import { useObservable } from '../state/observable.ts';
import { DEFAULT_THEME } from '../state/themes.ts';
import { entityChoices } from './EntityPicker.tsx';
import { Preview } from './Preview.tsx';

/** What the gallery's Template card shows: the time, the date and the sun, which every Home Assistant has. */
export const SAMPLE_TEMPLATE = "## {{ now().strftime('%H:%M') }}\n{{ now().strftime('%A %-d %B') }}\n*{{ states('sun.sun') | replace('_', ' ') | capitalize }}*";

/** A starting config for a type: the first fitting entity in the person's home, so its preview shows something real. */
export function sampleConfig(type: WidgetType, states: Parameters<typeof entityChoices>[0], areas: Record<string, string>): WidgetConfig {
  if (type.entities.count === 'none' || (type.id === 'people' && type.entities.count === 'many')) {
    if (type.id === 'assist') return { ...newConfig(type.id), options: { ...newConfig(type.id).options, prompt: 'Which lights are on?' } };
    if (type.id === 'template') return { ...newConfig(type.id), options: { ...newConfig(type.id).options, template: SAMPLE_TEMPLATE } };
    return newConfig(type.id);
  }
  const choices = entityChoices(states, areas, type.entities.domains).filter((s) => s.state !== 'unavailable');
  if (type.id === 'location') {
    // Someone whose place is known makes the better example.
    const known = choices.find((s) => s.state !== 'unknown') ?? choices[0];
    return newConfig(type.id, known ? [known.entity_id] : []);
  }
  // A type that also works with one entity (a switch, a light) starts with one; a list type with a few.
  if (type.entities.count === 'many' && !type.entities.min) return newConfig(type.id, choices.slice(0, 4).map((s) => s.entity_id));
  return newConfig(type.id, choices[0] ? [choices[0].entity_id] : []);
}

/** The app's main page: the widgets on the home screen, and every kind of widget to add. */
export function Gallery({
  home,
  placed,
  engine,
  onEdit,
  onAdd,
  onSettings,
}: {
  home: Home;
  placed: PlacedWidget[];
  /** False when the phone can't run widgets (no up-to-date system WebView). */
  engine: boolean;
  onEdit: (widget: PlacedWidget) => void;
  onAdd: (config: WidgetConfig) => void;
  onSettings: () => void;
}) {
  const { states, areas, connection, config: haConfig } = useObservable(home.state);
  const samples = useMemo(
    () => (states ? WIDGET_TYPES.map((type) => ({ type, config: sampleConfig(type, states, areas) })) : []),
    [states, areas],
  );
  const offline = connection.status !== 'ready';

  return (
    <div className="page">
      <PageHeader level={2}
        title="Widgets"
        subtitle={haConfig?.location_name ?? home.account.instanceName}
        actions={<IconButton icon="settings" label="Settings" onClick={onSettings} />}
      />

      {!engine ? (
        <Alert tone="warning" title="Widgets can't run on this phone yet">
          Update Android System WebView (or Chrome) from the Play Store, then open this app again.
        </Alert>
      ) : null}
      {offline && connection.status !== 'idle' ? (
        <Alert tone={connection.status === 'auth-failed' ? 'danger' : 'info'}>
          {connection.status === 'auth-failed' ? 'Home Assistant no longer accepts this login. Sign in again in Settings.' : 'Connecting to Home Assistant…'}
        </Alert>
      ) : null}

      {placed.length ? (
        <section>
          <h2 className="section-title">On your home screen</h2>
          <div className="widget-grid">
            {placed.map((widget) => (
              <PlacedCard key={widget.widgetId} home={home} widget={widget} onEdit={() => onEdit(widget)} />
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="section-title">{placed.length ? 'Add another' : 'Add a widget'}</h2>
        <p className="hint">Tap one to set it up. You can also long-press your home screen, choose Widgets, then Mosaic Widgets.</p>
        {!states ? <p className="muted">Loading your home…</p> : null}
        <div className="gallery">
          {samples.map(({ type, config }) => (
            <button key={type.id} type="button" className="gallery-item" onClick={() => onAdd(config)}>
              <span className="gallery-preview">
                <Preview home={home} config={config} theme={DEFAULT_THEME} size={type.size.width > 2 ? { width: 2, height: type.size.height } : type.size} />
              </span>
              <span className="gallery-name">{type.name}</span>
              <span className="gallery-text">{type.description}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function PlacedCard({ home, widget, onEdit }: { home: Home; widget: PlacedWidget; onEdit: () => void }) {
  const type = widgetType(widget.config?.type ?? widget.type ?? '');
  const theme: WidgetTheme = widget.theme ?? DEFAULT_THEME;
  if (!widget.config || !type) {
    return (
      <button type="button" className="placed placed-empty" onClick={onEdit}>
        <span className="gallery-name">{type?.name ?? 'Widget'}</span>
        <span className="gallery-text">Not set up yet: tap to choose what it shows</span>
      </button>
    );
  }
  const cells = { width: Math.min(type.size.width, 2), height: Math.min(type.size.height, 2) };
  return (
    <div className="placed">
      <Preview home={home} config={widget.config} theme={theme} size={cells} onTap={onEdit} />
      <span className="gallery-name">{widget.config.name || type.name}</span>
    </div>
  );
}
