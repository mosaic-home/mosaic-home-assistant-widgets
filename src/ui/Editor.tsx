import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  ChipGroup,
  ColorPicker,
  IconButton,
  ListItem,
  List,
  PageHeader,
  RadioGroup,
  SegmentedControl,
  Select,
  Slider,
  Switch,
  TextArea,
  TextField,
} from '@mosaic-home/design-system/react';
import { listenersFor, nameOf, widgetType, withDefaults, wrapBlocks, type CellSize, type EntityState, type OptionSpec, type WidgetConfig } from '@mosaic-home/ha-widgets';
import type { WidgetTheme } from '@mosaic-home/capacitor-ha-widgets';
import type { Home } from '../state/home.ts';
import { useObservable } from '../state/observable.ts';
import { ACCENTS, CORNERS, LOOKS, lookOf, widgetTheme, type LookId } from '../state/themes.ts';
import { EntityPicker, entityMark, isPeople } from './EntityPicker.tsx';
import { JinjaEditor } from './JinjaEditor.tsx';
import { Preview } from './Preview.tsx';
import { TemplateBlocks } from './TemplateBlocks.tsx';

export interface Draft {
  /** new: added from the app; placed: a widget on the home screen; configure: the launcher is placing it. */
  mode: 'new' | 'placed' | 'configure';
  widgetId?: number;
  config: WidgetConfig;
  theme: WidgetTheme;
  /** A placed widget's size in dp, as its launcher reports it. */
  dp?: { width: number; height: number };
}

/** Sizes to preview, from the type's smallest up to its usual size and a large one. */
function previewSizes(min: CellSize, usual: CellSize): CellSize[] {
  const all: CellSize[] = [
    { width: 1, height: 1 },
    { width: 2, height: 1 },
    { width: 2, height: 2 },
    { width: 3, height: 2 },
    { width: 4, height: 2 },
  ];
  const fits = all.filter((s) => s.width >= min.width && s.height >= min.height);
  if (!fits.some((s) => s.width === usual.width && s.height === usual.height)) fits.push(usual);
  return fits.sort((a, b) => a.width * a.height - b.width * b.height || a.width - b.width);
}

const sizeLabel = (s: CellSize) => `${s.width}×${s.height}`;
/** The Template widget's options shown as plain fields; its blocks have their own editor. */
const TEMPLATE_FIELDS: readonly string[] = ['target', 'tap'];
/** The preview-size choice that shows a placed widget at its own size. */
const AS_PLACED = 'placed';

/** Sets up one widget: what it shows, its name and options, its look; with a live preview. */
export function Editor({
  home,
  draft,
  canPin,
  onBack,
  onSave,
}: {
  home: Home;
  draft: Draft;
  /** Whether the launcher can place a widget the app asks for. */
  canPin: boolean;
  onBack: () => void;
  onSave: (draft: Draft) => Promise<void>;
}) {
  const type = widgetType(draft.config.type);
  const { states } = useObservable(home.state);
  const [config, setConfig] = useState<WidgetConfig>(() => withDefaults(draft.config));
  const initialLook = lookOf(draft.theme);
  const [look, setLook] = useState<LookId>(initialLook.look);
  const [accent, setAccent] = useState(initialLook.accent);
  const [corners, setCorners] = useState<WidgetTheme['corners']>(draft.theme.corners);
  const [opacity, setOpacity] = useState(draft.theme.opacity);
  const theme = useMemo(() => widgetTheme(look, accent, corners, opacity), [look, accent, corners, opacity]);
  const sizes = type ? previewSizes(type.minSize, type.size) : [{ width: 2, height: 2 }];
  const [size, setSize] = useState<CellSize>(type?.size ?? { width: 2, height: 2 });
  // A placed widget previews at its real size until another size is picked.
  const [asPlaced, setAsPlaced] = useState(Boolean(draft.dp));
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!type) {
    return (
      <div className="page">
        <PageHeader level={2} title="Widget" back={{ label: 'Back', onClick: onBack }} />
        <Alert tone="warning">This widget needs a newer version of the app.</Alert>
      </div>
    );
  }

  const setOption = (id: string, value: string | number | boolean) => setConfig((c) => ({ ...c, options: { ...c.options, [id]: value } }));
  const isTemplate = type.id === 'template';
  const needsEntity = type.entities.count !== 'none';
  const many = type.entities.count === 'many';
  const fewest = type.entities.min ?? (type.entities.count === 'one' ? 1 : 0);
  const missingEntity = needsEntity && config.entities.length < fewest;
  const moveEntity = (index: number, by: number) =>
    setConfig((c) => {
      const entities = [...c.entities];
      const [moved] = entities.splice(index, 1);
      if (moved === undefined) return c;
      entities.splice(Math.max(0, Math.min(entities.length, index + by)), 0, moved);
      return { ...c, entities };
    });
  const removeEntity = (entityId: string) => setConfig((c) => ({ ...c, entities: c.entities.filter((id) => id !== entityId) }));
  const missingPrompt = type.id === 'assist' && !String(config.options.prompt ?? '').trim();
  const ready = !missingEntity && !missingPrompt;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let saved = { ...config, name: config.name?.trim() || undefined } as WidgetConfig;
      if (isTemplate) {
        // Keep what the template reads, so the home screen redraws it only when that changes.
        const wrapped = wrapBlocks(saved);
        const result = wrapped ? await home.renderTemplate(wrapped.template) : null;
        const listeners = result && 'text' in result && result.listeners ? listenersFor(saved, result.listeners) : undefined;
        const { listeners: _old, ...rest } = saved;
        saved = listeners ? { ...rest, listeners } : rest;
      }
      await onSave({ ...draft, config: saved, theme });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the widget');
    } finally {
      setSaving(false);
    }
  };

  const primary =
    draft.mode === 'placed' ? 'Save' : draft.mode === 'configure' ? 'Add widget' : canPin ? 'Add to home screen' : 'How to add it';

  return (
    <div className="page editor">
      <PageHeader level={2} title={type.name} subtitle={type.description} back={{ label: draft.mode === 'configure' ? 'Cancel' : 'Back', onClick: onBack }} />

      <section className="editor-preview">
        <Preview home={home} config={config} theme={theme} size={size} dp={asPlaced ? draft.dp : undefined} interactive />
        {sizes.length > 1 || draft.dp ? (
          <ChipGroup
            label="Preview size"
            selection="single"
            chips={[...(draft.dp ? [{ value: AS_PLACED, label: 'As placed' }] : []), ...sizes.map((s) => ({ value: sizeLabel(s), label: sizeLabel(s) }))]}
            values={[asPlaced ? AS_PLACED : sizeLabel(size)]}
            onChange={(values) => {
              const value = values[0];
              if (value === undefined) return;
              setAsPlaced(value === AS_PLACED);
              setSize(sizes.find((s) => sizeLabel(s) === value) ?? size);
            }}
          />
        ) : null}
        <p className="hint">Buttons in the preview work. On the home screen, resize the widget to any of these sizes.</p>
      </section>

      {needsEntity ? (
        <section>
          <h2 className="section-title">{type.entities.label || 'Shows'}</h2>
          <List>
            {config.entities.length === 0 ? (
              <ListItem title={isPeople(type.entities.domains) ? 'Choose people' : many ? 'Choose entities' : 'Choose an entity'} icon="add" chevron onClick={() => setPicking(true)} />
            ) : (
              <>
                {config.entities.map((entityId, index) => {
                  const state = states?.[entityId] ?? null;
                  const subtitle = state ? entityId : 'Not found in Home Assistant';
                  return many ? (
                    <ListItem
                      key={entityId}
                      {...entityMark(home, state, entityId)}
                      title={nameOf(state, entityId)}
                      subtitle={subtitle}
                      trailing={
                        <span className="entity-order">
                          <IconButton icon="arrow-up" label="Move up" size="small" disabled={index === 0} onClick={() => moveEntity(index, -1)} />
                          <IconButton icon="arrow-down" label="Move down" size="small" disabled={index === config.entities.length - 1} onClick={() => moveEntity(index, 1)} />
                          <IconButton icon="close" label="Remove" size="small" onClick={() => removeEntity(entityId)} />
                        </span>
                      }
                    />
                  ) : (
                    <ListItem key={entityId} {...entityMark(home, state, entityId)} title={nameOf(state, entityId)} subtitle={subtitle} chevron onClick={() => setPicking(true)} />
                  );
                })}
                {many ? <ListItem title={type.entities.max && config.entities.length >= type.entities.max ? 'Change' : 'Add or change'} icon="edit" chevron onClick={() => setPicking(true)} /> : null}
              </>
            )}
          </List>
        </section>
      ) : null}

      {isTemplate ? <TemplateBlocks home={home} config={config} states={states ?? {}} onChange={setConfig} /> : null}

      <section className="editor-fields">
        <TextField
          label="Name"
          placeholder={config.entities.length === 1 && config.entities[0] ? nameOf(states?.[config.entities[0]] ?? null, config.entities[0]) : type.name}
          helper="Leave empty to use the entity's own name."
          value={config.name ?? ''}
          onChange={(e) => setConfig((c) => ({ ...c, name: e.target.value }))}
        />
        {type.options
          .filter((spec) => !isTemplate || TEMPLATE_FIELDS.includes(spec.id))
          .filter((spec) => !('when' in spec && spec.when) || withDefaults(config).options[spec.when.option] === spec.when.value)
          .map((spec) =>
            spec.kind === 'text' && spec.format === 'jinja' ? (
              <TemplateField key={spec.id} home={home} spec={spec} value={config.options[spec.id]} states={states ?? {}} onChange={(value) => setOption(spec.id, value)} />
            ) : (
              <OptionField key={spec.id} spec={spec} value={config.options[spec.id]} onChange={(value) => setOption(spec.id, value)} />
            ),
          )}
      </section>

      <section className="editor-fields">
        <h2 className="section-title">Look</h2>
        <Select label="Colours" options={LOOKS.map((l) => ({ value: l.id, label: l.label }))} value={look} onChange={(e) => setLook(e.target.value as LookId)} />
        {/* "Match phone" takes its accent from the phone's palette. */}
        {look === 'system' ? null : (
          <ChipGroup
            label="Accent"
            selection="single"
            chips={ACCENTS.map((a) => ({ value: a, label: a === 'default' ? 'Theme' : a[0]!.toUpperCase() + a.slice(1) }))}
            values={[accent]}
            onChange={(values) => setAccent((values[0] as typeof accent | undefined) ?? 'default')}
          />
        )}
        <ChipGroup
          label="Corners"
          selection="single"
          chips={CORNERS.map((c) => ({ value: c.value, label: c.label }))}
          values={[corners]}
          onChange={(values) => setCorners((values[0] as WidgetTheme['corners'] | undefined) ?? corners)}
        />
        <Slider
          label="Background"
          min={0}
          max={100}
          step={5}
          value={Math.round(opacity * 100)}
          showValue
          format={(v) => (v === 100 ? 'Solid' : v === 0 ? 'Clear' : `${v}%`)}
          onValueChange={(v) => setOpacity(v / 100)}
        />
      </section>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {missingEntity ? <p className="hint">Choose what the widget shows first.</p> : null}
      {missingPrompt ? <p className="hint">Write what to ask first.</p> : null}

      <div className="editor-actions">
        <Button variant="primary" fullWidth disabled={!ready} loading={saving} onClick={() => void save()}>
          {primary}
        </Button>
      </div>

      <EntityPicker
        home={home}
        open={picking}
        domains={type.entities.domains}
        many={many}
        {...(type.entities.max ? { max: type.entities.max } : {})}
        selected={config.entities}
        onClose={() => setPicking(false)}
        onChange={(entities) => setConfig((c) => ({ ...c, entities }))}
      />
    </div>
  );
}

/** A template option: the Jinja editor, with Home Assistant's error for it shown under the field as it is typed. */
function TemplateField({
  home,
  spec,
  value,
  states,
  onChange,
}: {
  home: Home;
  spec: Extract<OptionSpec, { kind: 'text' }>;
  value: unknown;
  states: Record<string, EntityState>;
  onChange: (value: string) => void;
}) {
  const text = typeof value === 'string' ? value : spec.default;
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!text.trim()) {
      setError(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void home.renderTemplate(text).then((result) => {
        if (live) setError('error' in result ? result.error : null);
      });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [home, text]);
  return <JinjaEditor label={spec.label} value={text} placeholder={spec.placeholder} states={states} error={error} onChange={onChange} />;
}

function OptionField({ spec, value, onChange }: { spec: OptionSpec; value: unknown; onChange: (value: string | number | boolean) => void }) {
  switch (spec.kind) {
    case 'boolean':
      return <Switch row label={spec.label} description={spec.help} checked={typeof value === 'boolean' ? value : spec.default} onChange={(e) => onChange(e.target.checked)} />;
    case 'number':
      return (
        <Slider
          label={spec.label}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          value={typeof value === 'number' ? value : spec.default}
          showValue
          format={(v) => `${v}${spec.unit ?? ''}`}
          onValueChange={onChange}
        />
      );
    case 'choice':
      // Side by side only when every label fits a third of a phone's width; longer ones go one per line.
      if (spec.choices.length <= 3 && spec.choices.some((c) => c.label.length > 12)) {
        return <RadioGroup legend={spec.label} options={spec.choices} value={typeof value === 'string' ? value : spec.default} onChange={onChange} />;
      }
      return spec.choices.length <= 3 ? (
        <div className="field-block">
          <span className="field-label">{spec.label}</span>
          <SegmentedControl label={spec.label} options={spec.choices} value={typeof value === 'string' ? value : spec.default} onChange={onChange} fullWidth />
        </div>
      ) : (
        <Select label={spec.label} options={spec.choices} value={typeof value === 'string' ? value : spec.default} onChange={(e) => onChange(e.target.value)} />
      );
    case 'text':
      if (spec.format === 'color') {
        return <ColorPicker label={spec.label} value={typeof value === 'string' && value ? value : spec.default} hexInput onChange={onChange} />;
      }
      return spec.multiline ? (
        <TextArea
          label={spec.label}
          placeholder={spec.placeholder}
          helper={spec.help}
          value={typeof value === 'string' ? value : spec.default}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <TextField label={spec.label} placeholder={spec.placeholder} helper={spec.help} value={typeof value === 'string' ? value : spec.default} onChange={(e) => onChange(e.target.value)} />
      );
  }
}
