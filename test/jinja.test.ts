import { describe, expect, it } from 'vitest';
import type { EntityState } from '@mosaic-home/ha-widgets';
import { apply, completions, inExpression, tokenize, wrap } from '../src/ui/jinja.ts';

const s = (entity_id: string, attributes: Record<string, unknown> = {}): EntityState => ({ entity_id, state: 'on', attributes });
const states: Record<string, EntityState> = Object.fromEntries(
  [s('light.kitchen', { brightness: 200, color_mode: 'hs' }), s('light.hall'), s('sensor.outside_temperature', { unit_of_measurement: '°C' }), s('sun.sun', { elevation: 12 })].map((x) => [x.entity_id, x]),
);
/** Completions with the cursor at `^` in `t`. */
const at = (t: string) => completions(t.replace('^', ''), t.indexOf('^'), states);

describe('template colouring', () => {
  it('splits text, delimiters, functions, strings, filters, keywords, numbers and comments', () => {
    const tokens = tokenize("Hi {{ states('sun.sun') | title }} {% if 1 > 0 %}x{% endif %}{# note #}");
    const kinds = tokens.filter((t) => t.kind !== 'text').map((t) => `${t.kind}:${t.text}`);
    expect(kinds).toEqual([
      'delim:{{',
      'function:states',
      'operator:(',
      "string:'sun.sun'",
      'operator:)',
      'operator:|',
      'filter:title',
      'delim:}}',
      'delim:{%',
      'keyword:if',
      'number:1',
      'operator:>',
      'number:0',
      'delim:%}',
      'delim:{%',
      'keyword:endif',
      'delim:%}',
      'comment:{# note #}',
    ]);
    expect(tokens.map((t) => t.text).join('')).toBe("Hi {{ states('sun.sun') | title }} {% if 1 > 0 %}x{% endif %}{# note #}");
  });

  it('keeps an unfinished template whole', () => {
    const t = "{{ states('light.ki";
    expect(tokenize(t).map((x) => x.text).join('')).toBe(t);
  });
});

describe('template completions', () => {
  it('offers nothing outside {{ }} and {% %}', () => {
    expect(inExpression('plain sta', 9)).toBe(false);
    expect(at('plain sta^')).toEqual([]);
    expect(at('{{ 1 }} sta^')).toEqual([]);
  });

  it('offers entity ids in a quote, starting with what is typed', () => {
    expect(at("{{ states('li^') }}").map((c) => c.label)).toEqual(['light.hall', 'light.kitchen']);
    expect(at("{{ states('temp^') }}").map((c) => c.label)).toEqual(['sensor.outside_temperature']);
  });

  it("offers the entity's attributes as state_attr's second argument", () => {
    expect(at("{{ state_attr('light.kitchen', 'b^') }}").map((c) => c.label)).toEqual(['brightness']);
    expect(at("{{ state_attr('sun.sun', '^') }}").map((c) => c.label)).toEqual(['elevation']);
  });

  it('offers filters after a pipe, functions and keywords for a word, domains after states.', () => {
    expect(at('{{ x | ro^').map((c) => c.label)).toEqual(['round', 'from_json']);
    expect(at('{{ x |fl^').map((c) => c.insert)).toEqual(['float(0)']);
    expect(at('{{ state_^').map((c) => c.label)).toEqual(['state_attr', 'state_translated', 'is_state_attr']);
    expect(at('{% en^').map((c) => c.label)).toContain('endif');
    expect(at('{{ states.l^').map((c) => c.label)).toEqual(['light']);
    expect(at('{{ states.light.h^').map((c) => c.label)).toEqual(['hall', 'kitchen']);
  });

  it('applies a completion: a function puts the cursor inside its quotes', () => {
    const t = '{{ sta }}';
    const [offer] = completions(t, 6, states);
    expect(offer?.label).toBe('state_attr');
    expect(apply(t, offer!)).toEqual({ text: "{{ state_attr('', '') }}", cursor: 15 });
    const id = at("{{ states('light.k^') }}")[0]!;
    expect(apply("{{ states('light.k') }}", id).text).toBe("{{ states('light.kitchen') }}");
  });

  it('wraps the selection with a snippet', () => {
    expect(wrap('warm today', 0, 4, '**', '**')).toEqual({ text: '**warm** today', start: 2, end: 6 });
  });
});
