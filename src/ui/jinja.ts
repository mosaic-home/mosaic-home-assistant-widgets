/**
 * The Template widget's editor, the parts without a screen: Home Assistant Jinja split into tokens for colouring,
 * and what to offer at the cursor (entity ids, attributes, functions, filters, keywords). The template itself always
 * goes to Home Assistant unchanged.
 */
import type { EntityState } from '@mosaic-home/ha-widgets';

export type TokenKind = 'text' | 'delim' | 'keyword' | 'function' | 'filter' | 'string' | 'number' | 'comment' | 'operator' | 'name';

export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = ['if', 'elif', 'else', 'endif', 'for', 'endfor', 'in', 'not', 'and', 'or', 'is', 'set', 'endset', 'macro', 'endmacro', 'true', 'false', 'none', 'True', 'False', 'None', 'loop', 'break', 'continue', 'with', 'endwith', 'raw', 'endraw'];

/** Home Assistant's template functions and globals, with what is inserted (a cursor `|` marks where it goes). */
export const FUNCTIONS: readonly { name: string; insert: string }[] = [
  { name: 'states', insert: "states('|')" },
  { name: 'state_attr', insert: "state_attr('|', '')" },
  { name: 'is_state', insert: "is_state('|', '')" },
  { name: 'is_state_attr', insert: "is_state_attr('|', '', '')" },
  { name: 'has_value', insert: "has_value('|')" },
  { name: 'state_translated', insert: "state_translated('|')" },
  { name: 'now', insert: 'now()|' },
  { name: 'today_at', insert: "today_at('|')" },
  { name: 'as_timestamp', insert: 'as_timestamp(|)' },
  { name: 'as_datetime', insert: 'as_datetime(|)' },
  { name: 'relative_time', insert: 'relative_time(|)' },
  { name: 'time_since', insert: 'time_since(|)' },
  { name: 'time_until', insert: 'time_until(|)' },
  { name: 'timedelta', insert: 'timedelta(|)' },
  { name: 'expand', insert: "expand('|')" },
  { name: 'area_name', insert: "area_name('|')" },
  { name: 'area_entities', insert: "area_entities('|')" },
  { name: 'floor_name', insert: "floor_name('|')" },
  { name: 'label_entities', insert: "label_entities('|')" },
  { name: 'device_attr', insert: "device_attr('|', '')" },
  { name: 'device_id', insert: "device_id('|')" },
  { name: 'distance', insert: "distance('|')" },
  { name: 'closest', insert: "closest('|')" },
  { name: 'integration_entities', insert: "integration_entities('|')" },
  { name: 'iif', insert: 'iif(|)' },
  { name: 'range', insert: 'range(|)' },
  { name: 'min', insert: 'min(|)' },
  { name: 'max', insert: 'max(|)' },
  { name: 'float', insert: 'float(|)' },
  { name: 'int', insert: 'int(|)' },
];

/** Jinja and Home Assistant filters, inserted after a `|`. */
export const FILTERS: readonly string[] = [
  'float(0)',
  'int(0)',
  'round(1)',
  'default()',
  'title',
  'upper',
  'lower',
  'capitalize',
  'replace(\'\', \'\')',
  'join(\', \')',
  'list',
  'length',
  'count',
  'first',
  'last',
  'sort',
  'reverse',
  'unique',
  'sum',
  'min',
  'max',
  'map(attribute=\'name\')',
  'selectattr(\'state\', \'eq\', \'on\')',
  'rejectattr(\'state\', \'eq\', \'unavailable\')',
  'select(\'is_state\', \'on\')',
  'timestamp_custom(\'%H:%M\')',
  'timestamp_local',
  'as_datetime',
  'as_timestamp',
  'relative_time',
  'to_json',
  'from_json',
  'regex_replace(\'\', \'\')',
  'regex_match(\'\')',
  'abs',
  'trim',
  'truncate(20)',
  'string',
  'is_defined',
  'iif(\'\', \'\')',
];

const FUNCTION_NAMES = new Set(FUNCTIONS.map((f) => f.name));

/** Tokens of a template, for colouring. Text outside `{{ }}`, `{% %}` and `{# #}` is plain. */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const push = (kind: TokenKind, text: string): void => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind && (kind === 'text' || kind === 'comment')) last.text += text;
    else tokens.push({ kind, text });
  };
  let i = 0;
  while (i < source.length) {
    const open = source.slice(i).search(/\{[{%#]/);
    if (open < 0) {
      push('text', source.slice(i));
      break;
    }
    push('text', source.slice(i, i + open));
    i += open;
    const kind = source[i + 1];
    if (kind === '#') {
      const end = source.indexOf('#}', i + 2);
      const stop = end < 0 ? source.length : end + 2;
      push('comment', source.slice(i, stop));
      i = stop;
      continue;
    }
    const close = kind === '{' ? '}}' : '%}';
    push('delim', source.slice(i, i + 2));
    i += 2;
    const end = source.indexOf(close, i);
    const stop = end < 0 ? source.length : end;
    expression(source.slice(i, stop), push);
    i = stop;
    if (end >= 0) {
      push('delim', close);
      i += 2;
    }
  }
  return tokens;
}

function expression(src: string, push: (kind: TokenKind, text: string) => void): void {
  let afterPipe = false;
  for (let i = 0; i < src.length; ) {
    const rest = src.slice(i);
    const ws = /^\s+/.exec(rest);
    if (ws) {
      push('text', ws[0]);
      i += ws[0].length;
      continue;
    }
    const str = /^(['"])(?:\\.|(?!\1)[^\\])*\1?/.exec(rest);
    if (str) {
      push('string', str[0]);
      i += str[0].length;
      afterPipe = false;
      continue;
    }
    const num = /^\d+(\.\d+)?/.exec(rest);
    if (num) {
      push('number', num[0]);
      i += num[0].length;
      continue;
    }
    const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
    if (word) {
      const w = word[0];
      push(afterPipe ? 'filter' : KEYWORDS.includes(w) ? 'keyword' : FUNCTION_NAMES.has(w) && /^\s*\(/.test(rest.slice(w.length)) ? 'function' : 'name', w);
      i += w.length;
      afterPipe = false;
      continue;
    }
    if (rest[0] === '|') afterPipe = true;
    push('operator', rest[0]!);
    i++;
  }
}

/** One thing to offer: its label, and the text that replaces `from..to` of the template, with the cursor after. */
export interface Completion {
  label: string;
  insert: string;
  from: number;
  to: number;
  /** Where the cursor goes, from `from`; the end of `insert` when unset. */
  cursor?: number;
}

/** Whether `at` is inside a Jinja expression (`{{ … }}` or `{% … %}`) of `source`. */
export function inExpression(source: string, at: number): boolean {
  const before = source.slice(0, at);
  const open = Math.max(before.lastIndexOf('{{'), before.lastIndexOf('{%'));
  if (open < 0) return false;
  const close = Math.max(before.lastIndexOf('}}'), before.lastIndexOf('%}'));
  return close < open;
}

/** What to offer at `at`: attributes, entity ids, filters, functions and keywords, best first, at most `limit`. */
export function completions(source: string, at: number, states: Record<string, EntityState>, limit = 8): Completion[] {
  if (!inExpression(source, at)) return [];
  const before = source.slice(0, at);
  // Inside a quote: an attribute of state_attr's entity, or an entity id.
  const quoted = /(['"])([^'"]*)$/.exec(before);
  if (quoted && (before.slice(0, quoted.index).match(/['"]/g)?.length ?? 0) % 2 === 0) {
    const typed = quoted[2]!;
    const from = at - typed.length;
    const attrCall = /(?:state_attr|is_state_attr)\(\s*['"]([a-z0-9_]+\.[a-z0-9_]+)['"]\s*,\s*['"][^'"]*$/.exec(before);
    if (attrCall) {
      const attributes = Object.keys(states[attrCall[1]!]?.attributes ?? {});
      return rank(attributes, typed).slice(0, limit).map((a) => ({ label: a, insert: a, from, to: at }));
    }
    const ids = Object.keys(states);
    return rank(ids, typed)
      .slice(0, limit)
      .map((id) => ({ label: id, insert: id, from, to: at }));
  }
  // `states.` then a domain, `states.light.` then an object id.
  const dotted = /states\.([a-z0-9_]*)(?:\.([a-z0-9_]*))?$/.exec(before);
  if (dotted) {
    if (dotted[2] === undefined) {
      const typed = dotted[1]!;
      const domains = [...new Set(Object.keys(states).map((id) => id.split('.')[0]!))];
      return rank(domains, typed).slice(0, limit).map((d) => ({ label: d, insert: d, from: at - typed.length, to: at }));
    }
    const typed = dotted[2];
    const objects = Object.keys(states)
      .filter((id) => id.startsWith(`${dotted[1]}.`))
      .map((id) => id.slice(dotted[1]!.length + 1));
    return rank(objects, typed).slice(0, limit).map((o) => ({ label: o, insert: o, from: at - typed.length, to: at }));
  }
  // After a pipe: a filter.
  const piped = /\|\s*([a-z_]*)$/.exec(before);
  if (piped) {
    const typed = piped[1]!;
    return rank([...FILTERS], typed, (f) => f.replace(/\(.*$/, ''))
      .slice(0, limit)
      .map((f) => ({ label: f.replace(/\(.*$/, ''), insert: f, from: at - typed.length, to: at }));
  }
  // A word being typed: functions, then keywords.
  const word = /([A-Za-z_][A-Za-z0-9_]*)$/.exec(before);
  if (!word || word[1]!.length < 1) return [];
  const typed = word[1]!;
  const from = at - typed.length;
  const fns = rank(
    FUNCTIONS.map((f) => f.name),
    typed,
  ).map((name): Completion => {
    const insert = FUNCTIONS.find((f) => f.name === name)!.insert;
    return { label: name, insert: insert.replace('|', ''), from, to: at, cursor: insert.indexOf('|') };
  });
  const keys = rank(KEYWORDS.filter((k) => k === k.toLowerCase()), typed).map((k): Completion => ({ label: k, insert: k, from, to: at }));
  return [...fns, ...keys].filter((c) => c.label !== typed).slice(0, limit);
}

/** Candidates that start with `typed` first, then those containing it, each alphabetical; nothing when typed is all. */
function rank(candidates: string[], typed: string, key: (c: string) => string = (c) => c): string[] {
  const t = typed.toLowerCase();
  const starts: string[] = [];
  const contains: string[] = [];
  for (const c of candidates) {
    const k = key(c).toLowerCase();
    if (k.startsWith(t)) starts.push(c);
    else if (t && k.includes(t)) contains.push(c);
  }
  return [...starts.sort(), ...contains.sort()];
}

/** The template with a completion applied, and where the cursor goes. */
export function apply(source: string, completion: Completion): { text: string; cursor: number } {
  const text = source.slice(0, completion.from) + completion.insert + source.slice(completion.to);
  return { text, cursor: completion.from + (completion.cursor ?? completion.insert.length) };
}

/** A snippet for the toolbar, around the selection `start..end` (Markdown wraps it; Jinja puts it inside). */
export function wrap(source: string, start: number, end: number, before: string, after: string): { text: string; start: number; end: number } {
  const text = source.slice(0, start) + before + source.slice(start, end) + after + source.slice(end);
  return { text, start: start + before.length, end: end + before.length };
}
