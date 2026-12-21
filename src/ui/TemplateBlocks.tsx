import { useEffect, useState } from 'react';
import { ChipGroup, IconButton, List, ListItem } from '@mosaic-home/design-system/react';
import {
  BLOCK_LABELS,
  STARTERS,
  blockSource,
  cleanError,
  errorBlock,
  nameOf,
  parseBlocks,
  starterConfig,
  usedBlocks,
  wrapBlocks,
  type BlockId,
  type EntityState,
  type WidgetConfig,
} from '@mosaic-home/ha-widgets';
import type { Home } from '../state/home.ts';
import { EntityPicker, entityMark } from './EntityPicker.tsx';
import { JinjaEditor } from './JinjaEditor.tsx';

/** What a block starts with when it is added from its chip. */
const FIRST_TEXT: Record<BlockId, string> = {
  icon: 'mdi:home',
  face: '{{ entity }}',
  title: 'Title',
  value: '{{ states(entity) }}',
  unit: "{{ state_attr(entity, 'unit_of_measurement') }}",
  rows: "[{'title': 'Kitchen', 'chip': 'On', 'tone': 'good'}]",
  line1: "{{ state_attr(entity, 'friendly_name') }}",
  line2: '',
  line3: '',
  progress: '{{ states(entity) | float(0) }}',
  colorRule: "{{ 'good' if is_state(entity, 'on') else 'off' }}",
  template: '## {{ states(entity) }}',
};

/** The blocks offered as chips, in the order a card reads. */
const ADDABLE: readonly BlockId[] = ['icon', 'face', 'title', 'value', 'unit', 'rows', 'line1', 'line2', 'line3', 'progress', 'colorRule'];

/** A rendered block in a few words, for beside its label. */
function liveText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return `${value.length} ${value.length === 1 ? 'row' : 'rows'}`;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text.trim().startsWith('[')) {
    const rows = parseBlocks(`{"r": ${text}}`)?.r;
    if (Array.isArray(rows)) return `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`;
  }
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

interface Live {
  values: Record<string, unknown>;
  errors: Partial<Record<BlockId, string>>;
  /** An error no single block explains. */
  general?: string;
}

/**
 * The Template widget's editor: starters on top, the entities a starter reads, then each block with its live value
 * beside its label and Home Assistant's error under it; more blocks are added from chips.
 */
export function TemplateBlocks({
  home,
  config,
  states,
  onChange,
}: {
  home: Home;
  config: WidgetConfig;
  states: Record<string, EntityState>;
  onChange: (update: (config: WidgetConfig) => WidgetConfig) => void;
}) {
  const starterId = typeof config.options.starter === 'string' ? config.options.starter : 'blank';
  const starter = STARTERS.find((s) => s.id === starterId) ?? STARTERS[STARTERS.length - 1]!;
  const blocks = usedBlocks(config);
  const [picking, setPicking] = useState(false);
  const [live, setLive] = useState<Live>({ values: {}, errors: {} });
  const wrapped = wrapBlocks(config);
  const template = wrapped?.template ?? '';

  useEffect(() => {
    if (!wrapped) {
      setLive({ values: {}, errors: {} });
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      void home.renderTemplate(wrapped.template).then(async (result) => {
        if (!current) return;
        if (!('error' in result)) {
          setLive({ values: parseBlocks(result.text) ?? {}, errors: {} });
          return;
        }
        const error = cleanError(result.error);
        const named = errorBlock(error, wrapped.ranges);
        if (named) {
          setLive((last) => ({ values: last.values, errors: { [named]: error } }));
          return;
        }
        // Home Assistant's message names no line: render each block alone to find the ones that fail.
        const errors: Partial<Record<BlockId, string>> = {};
        await Promise.all(
          blocks.map(async (id) => {
            const alone = wrapBlocks(config, [id]);
            if (!alone) return;
            const own = await home.renderTemplate(alone.template);
            if ('error' in own) errors[id] = cleanError(own.error);
          }),
        );
        if (!current) return;
        setLive((last) => ({ values: last.values, errors, ...(Object.keys(errors).length ? {} : { general: error }) }));
      });
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // The wrapped template says everything the render depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home, template]);

  const setBlock = (id: BlockId, text: string) => onChange((c) => ({ ...c, options: { ...c.options, [id]: text } }));
  const addable = ADDABLE.filter((id) => !blocks.includes(id));
  const entityLabel = starter.entity?.label ?? 'Entity (optional; "entity" in the templates)';
  const many = Boolean(starter.entity?.many);

  return (
    <>
      <section>
        <ChipGroup
          label="Start from"
          selection="single"
          chips={STARTERS.map((s) => ({ value: s.id, label: s.name }))}
          values={[starter.id]}
          onChange={(values) => {
            const id = values[0];
            if (id === undefined || id === starter.id) return;
            onChange((c) => ({ ...starterConfig(id, c.entities, home.context()), ...(c.name ? { name: c.name } : {}) }));
          }}
        />
      </section>

      <section>
        <h2 className="section-title">{entityLabel}</h2>
        <List>
          {config.entities.map((entityId) => {
            const state = states[entityId] ?? null;
            return (
              <ListItem
                key={entityId}
                {...entityMark(home, state, entityId)}
                title={nameOf(state, entityId)}
                subtitle={state ? entityId : 'Not found in Home Assistant'}
                trailing={<IconButton icon="close" label="Remove" size="small" onClick={() => onChange((c) => ({ ...c, entities: c.entities.filter((e) => e !== entityId) }))} />}
              />
            );
          })}
          <ListItem title={config.entities.length ? (many ? 'Add or change' : 'Change') : many ? 'Choose (everyone when none)' : 'Choose'} icon={config.entities.length ? 'edit' : 'add'} chevron onClick={() => setPicking(true)} />
        </List>
        {starter.entity?.hint ? <p className="hint">{starter.entity.hint}</p> : null}
      </section>

      <section className="editor-fields template-blocks">
        <h2 className="section-title">Blocks</h2>
        {live.general ? <p className="jinja-error" role="alert">{live.general}</p> : null}
        {blocks.map((id) => (
          <div key={id} className="template-block">
            <div className="template-block-head">
              <span className="template-block-live">{liveText(live.values[id])}</span>
              <IconButton icon="close" label={`Remove ${BLOCK_LABELS[id]}`} size="small" onClick={() => setBlock(id, '')} />
            </div>
            <JinjaEditor label={BLOCK_LABELS[id]} value={blockSource(config, id)} states={states} error={live.errors[id] ?? null} markdown={id === 'template'} onChange={(text) => setBlock(id, text)} />
          </div>
        ))}
        {addable.length ? (
          <ChipGroup
            label="Add"
            selection="multiple"
            chips={addable.map((id) => ({ value: id, label: BLOCK_LABELS[id] }))}
            values={[]}
            onChange={(values) => {
              const id = values[0] as BlockId | undefined;
              if (id) setBlock(id, FIRST_TEXT[id] || 'Text');
            }}
          />
        ) : null}
      </section>

      <EntityPicker
        home={home}
        open={picking}
        domains={starter.entity?.domains ?? []}
        many={many}
        selected={config.entities}
        onClose={() => setPicking(false)}
        onChange={(entities) => onChange((c) => ({ ...c, entities }))}
      />
    </>
  );
}
