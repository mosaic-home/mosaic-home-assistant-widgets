import { useEffect, useMemo, useRef, useState } from 'react';
import type { EntityState } from '@mosaic-home/ha-widgets';
import { apply, completions, tokenize, wrap, type Completion } from './jinja.ts';

/** Snippets on the toolbar: Jinja goes around the selection, Markdown wraps it. */
const SNIPPETS: readonly { label: string; title: string; before: string; after: string; line?: boolean; markdown?: boolean }[] = [
  { label: '{{ }}', title: 'Value', before: '{{ ', after: ' }}' },
  { label: 'if', title: 'If', before: '{% if  %}', after: '{% endif %}' },
  { label: 'for', title: 'For each', before: '{% for x in  %}', after: '{% endfor %}' },
  { label: 'B', title: 'Bold', before: '**', after: '**', markdown: true },
  { label: 'I', title: 'Italic', before: '*', after: '*', markdown: true },
  { label: 'H', title: 'Heading', before: '## ', after: '', line: true, markdown: true },
  { label: '•', title: 'List', before: '- ', after: '', line: true, markdown: true },
  { label: '▦', title: 'Table', before: '| Name | Value |\n|---|---|\n| ', after: ' |  |', line: true, markdown: true },
];

/**
 * A Home Assistant template field: coloured Jinja under a transparent text area (same font and wrapping), completions
 * for what is being typed, a toolbar of snippets, and Home Assistant's error for the template under it.
 */
export function JinjaEditor({
  label,
  value,
  placeholder,
  states,
  error,
  markdown = true,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string | undefined;
  states: Record<string, EntityState>;
  /** Home Assistant's message when it can't render the template. */
  error?: string | null | undefined;
  /** False: a short field that grows with its text, its tools shown while it is being edited. */
  markdown?: boolean;
  onChange: (value: string) => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const shade = useRef<HTMLPreElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const pending = useRef<{ start: number; end: number } | null>(null);
  const tokens = useMemo(() => tokenize(value), [value]);
  const offers: Completion[] = useMemo(() => (cursor === null ? [] : completions(value, cursor, states)), [value, cursor, states]);

  // A change made here (a completion, a snippet) puts the cursor where it belongs once React has drawn the text.
  useEffect(() => {
    const el = area.current;
    if (el && pending.current) {
      el.focus();
      el.setSelectionRange(pending.current.start, pending.current.end);
      setCursor(pending.current.end);
      pending.current = null;
    }
  }, [value]);

  const track = (): void => {
    const el = area.current;
    if (!el) return;
    setCursor(el.selectionStart === el.selectionEnd ? el.selectionStart : null);
    if (shade.current) shade.current.scrollTop = el.scrollTop;
  };

  const take = (offer: Completion): void => {
    const next = apply(value, offer);
    pending.current = { start: next.cursor, end: next.cursor };
    onChange(next.text);
  };

  const snippet = (s: (typeof SNIPPETS)[number]): void => {
    const el = area.current;
    let start = el?.selectionStart ?? value.length;
    let end = el?.selectionEnd ?? value.length;
    if (s.line) {
      // Line snippets start at the beginning of the line.
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      if (start !== lineStart) {
        const next = wrap(value, start, start, `\n${s.before}`, s.after);
        pending.current = { start: next.start, end: next.end };
        onChange(next.text);
        return;
      }
      start = lineStart;
      end = Math.max(end, start);
    }
    const next = wrap(value, start, end, s.before, s.after);
    // An "if" or "for" puts the cursor where its condition goes.
    const into = s.label === 'if' ? start + 6 : s.label === 'for' ? start + 12 : null;
    pending.current = into !== null && start === end ? { start: into, end: into } : { start: next.start, end: next.end };
    onChange(next.text);
  };

  return (
    <div className={markdown ? 'jinja' : 'jinja is-short'}>
      <span className="field-label">{label}</span>
      <div className="jinja-tools" role="toolbar" aria-label="Insert">
        {SNIPPETS.filter((s) => markdown || !s.markdown).map((s) => (
          <button key={s.title} type="button" className={`jinja-tool jinja-tool-${s.title.toLowerCase().replace(/\s+/g, '-')}`} title={s.title} aria-label={s.title} onMouseDown={(e) => e.preventDefault()} onClick={() => snippet(s)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className={`jinja-box${error ? ' has-error' : ''}`}>
        <pre ref={shade} className="jinja-shade" aria-hidden="true">
          {tokens.map((t, i) => (
            <span key={i} className={`jt-${t.kind}`}>
              {t.text}
            </span>
          ))}
          {'\n'}
        </pre>
        <textarea
          ref={area}
          className="jinja-input"
          aria-label={label}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          rows={markdown ? 5 : 1}
          onChange={(e) => {
            onChange(e.target.value);
            setCursor(e.target.selectionStart);
          }}
          onSelect={track}
          onKeyUp={track}
          onClick={track}
          onScroll={track}
          onBlur={() => setTimeout(() => setCursor(null), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && offers[0]) {
              e.preventDefault();
              take(offers[0]);
            }
          }}
        />
      </div>
      {offers.length ? (
        <div className="jinja-offers" role="listbox" aria-label="Suggestions">
          {offers.map((o) => (
            <button key={o.label} type="button" role="option" aria-selected={false} className="jinja-offer" onMouseDown={(e) => e.preventDefault()} onClick={() => take(o)}>
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <div className="jinja-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
