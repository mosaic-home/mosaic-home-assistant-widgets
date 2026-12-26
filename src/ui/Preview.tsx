import { useState, type CSSProperties } from 'react';
import { iconPath } from '@mosaic-home/ha-widgets/icons';
import { confirm } from '@mosaic-home/design-system/react';
import { WidgetView } from '@mosaic-home/ha-widgets/react';
import { confirmationFor, gridDp, type Action, type CellSize, type WidgetConfig } from '@mosaic-home/ha-widgets';
import { homeWidgets, type WidgetTheme } from '@mosaic-home/capacitor-ha-widgets';
import type { Home } from '../state/home.ts';
import { launcher } from '../state/launcher.ts';
import { useObservable } from '../state/observable.ts';
import { previewStyle } from '../state/themes.ts';
import { useDarkMode, useLiveView } from './hooks.ts';

/**
 * A widget as it will look on the home screen, drawn from the live states in its own theme at the size
 * this phone's launcher gives those cells (1 dp = 1 CSS px), or at `dp` (a placed widget's own size). With
 * `interactive`, its buttons work (they control the home, as the widget will).
 */
export function Preview({
  home,
  config,
  theme,
  size,
  dp,
  interactive = false,
  onTap,
}: {
  home: Home;
  config: WidgetConfig;
  theme: WidgetTheme;
  size: CellSize;
  /** Its exact size in dp, when known (a placed widget); else the cells on the launcher's grid. */
  dp?: { width: number; height: number } | undefined;
  interactive?: boolean;
  /** Tapping the preview itself (when not interactive). */
  onTap?: () => void;
}) {
  const dark = useDarkMode();
  const [answer, setAnswer] = useState<{ text: string; at: number } | undefined>();
  // While editing, a template that stops rendering keeps its last good look; the error shows under its block.
  const view = useLiveView(home, config, answer, interactive);
  // As on the home screen: with "ask before acting" on, a tap that changes something asks first.
  const run = async (action: Action) => {
    const asked = view ? confirmationFor(view, action) : null;
    if (asked && (await homeWidgets.getConfirm()) && !(await confirm({ title: asked.question, confirmLabel: asked.button }))) return;
    if (action.kind === 'assist') setAnswer({ text: 'Asking…', at: Date.now() });
    void home
      .run(action)
      .then((text) => {
        if (text !== null) setAnswer({ text, at: Date.now() });
      })
      .catch((error: unknown) => {
        if (action.kind === 'assist') setAnswer({ text: error instanceof Error ? error.message : 'Something went wrong', at: Date.now() });
      });
  };
  const device = useObservable(launcher);
  const box = dp ?? gridDp(size, device.grid);
  const style = previewStyle(theme, dark, device) as CSSProperties;
  return (
    <div className="preview" style={style} onClick={interactive ? undefined : onTap} role={onTap && !interactive ? 'button' : undefined}>
      {view ? (
        <WidgetView
          view={view}
          size={size}
          dp={box}
          icon={iconPath}
          picture={(picture) => home.pictureUrl(picture)}
          {...(interactive ? { onAction: (action: Action) => void run(action) } : {})}
        />
      ) : (
        <div className="preview-loading" style={{ width: box.width, height: box.height }} />
      )}
    </div>
  );
}
