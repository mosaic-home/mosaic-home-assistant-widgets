import { useMemo, useState, type ReactNode } from 'react';
import { Avatar, BottomSheet, Button, ListItem, List, SearchField } from '@mosaic-home/design-system/react';
import { iconPath } from '@mosaic-home/ha-widgets/icons';
import { iconOf, nameOf, stateText, type EntityState } from '@mosaic-home/ha-widgets';
import type { Home } from '../state/home.ts';
import { useObservable } from '../state/observable.ts';

/** Entities of the given domains (all when empty), named and sorted by area then name. */
export function entityChoices(states: Record<string, EntityState>, areas: Record<string, string>, domains: string[]): EntityState[] {
  return Object.values(states)
    .filter((s) => domains.length === 0 || domains.includes(s.entity_id.slice(0, s.entity_id.indexOf('.'))))
    .sort((a, b) => {
      const areaA = areas[a.entity_id];
      const areaB = areas[b.entity_id];
      // Entities in an area first, by area; the rest after them.
      const area = areaA && areaB ? areaA.localeCompare(areaB) : areaA ? -1 : areaB ? 1 : 0;
      return area || nameOf(a, a.entity_id).localeCompare(nameOf(b, b.entity_id));
    });
}

/** Whether a widget takes only people, who are shown by their photos. */
export const isPeople = (domains: string[]): boolean => domains.length === 1 && domains[0] === 'person';

/** How an entity looks in a list: a person's photo (or initials), else its icon. */
export function entityMark(home: Home, state: EntityState | null, entityId: string): { leading: ReactNode } | { icon: string } {
  if (!entityId.startsWith('person.')) return { icon: iconPath(iconOf(state, entityId)) };
  const photo = state?.attributes.entity_picture;
  const src = typeof photo === 'string' && photo ? home.pictureUrl({ kind: 'url', url: photo }) : null;
  return { leading: <Avatar name={nameOf(state, entityId)} size="small" {...(src ? { src } : {})} /> };
}

/** Picks one entity, or several, from a searchable list. */
export function EntityPicker({
  home,
  open,
  domains,
  many,
  max,
  selected,
  onClose,
  onChange,
}: {
  home: Home;
  open: boolean;
  domains: string[];
  many: boolean;
  max?: number;
  selected: string[];
  onClose: () => void;
  onChange: (entities: string[]) => void;
}) {
  const { states, areas } = useObservable(home.state);
  const [query, setQuery] = useState('');
  const choices = useMemo(() => entityChoices(states ?? {}, areas, domains), [states, areas, domains]);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = choices
    .filter((s) => {
      const text = `${nameOf(s, s.entity_id)} ${s.entity_id} ${areas[s.entity_id] ?? ''}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .slice(0, 200);

  const toggle = (entityId: string) => {
    if (!many) {
      onChange([entityId]);
      onClose();
      return;
    }
    if (selected.includes(entityId)) onChange(selected.filter((id) => id !== entityId));
    else if (!max || selected.length < max) onChange([...selected, entityId]);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isPeople(domains) ? 'Choose people' : many ? 'Choose entities' : 'Choose an entity'}
      footer={many ? <Button variant="primary" fullWidth onClick={onClose}>{`Done${selected.length ? ` (${selected.length})` : ''}`}</Button> : undefined}
    >
      <div className="picker">
        <SearchField value={query} onValueChange={setQuery} label={isPeople(domains) ? 'Search people' : 'Search entities'} placeholder={isPeople(domains) ? 'Search by name' : 'Search by name, room or id'} />
        {states === null ? (
          <p className="muted">Loading entities…</p>
        ) : shown.length === 0 ? (
          <p className="muted">{choices.length ? 'Nothing matches.' : 'Nothing in your Home Assistant fits this widget.'}</p>
        ) : (
          <List>
            {shown.map((state) => (
              <ListItem
                key={state.entity_id}
                {...entityMark(home, state, state.entity_id)}
                title={nameOf(state, state.entity_id)}
                subtitle={[areas[state.entity_id], stateText(state)].filter(Boolean).join(' · ')}
                trailing={selected.includes(state.entity_id) ? <span className="picker-check" aria-label="Chosen">✓</span> : undefined}
                onClick={() => toggle(state.entity_id)}
              />
            ))}
          </List>
        )}
      </div>
    </BottomSheet>
  );
}
