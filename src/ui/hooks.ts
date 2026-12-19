import { useEffect, useState } from 'react';
import { buildView, type View, type WidgetConfig } from '@mosaic-home/ha-widgets';
import type { Home } from '../state/home.ts';
import { useObservable } from '../state/observable.ts';

/** Whether the phone is in dark mode, following changes. */
export function useDarkMode(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return dark;
}

/** A widget's view from the live states, rebuilt as they change. */
export function useLiveView(home: Home, config: WidgetConfig, answer?: { text: string; at: number }): View | null {
  const { states } = useObservable(home.state);
  const [view, setView] = useState<View | null>(null);
  const key = JSON.stringify(config);
  useEffect(() => {
    let cancelled = false;
    void home.dataFor(config, answer).then((data) => {
      if (!cancelled) setView(buildView(config, data, home.context()));
    });
    return () => {
      cancelled = true;
    };
    // The config is compared by value (key); states and answers redraw it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home, key, states, answer]);
  return view;
}
