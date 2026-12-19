import { useState, type CSSProperties } from 'react';
import { iconPath } from '@mosaic-home/ha-widgets/icons';
import { WidgetView } from '@mosaic-home/ha-widgets/react';
import { cellDp, type Action, type CellSize, type WidgetConfig } from '@mosaic-home/ha-widgets';
import type { WidgetTheme } from '@mosaic-home/capacitor-ha-widgets';
import type { Home } from '../state/home.ts';
import { previewStyle } from '../state/themes.ts';
import { useDarkMode, useLiveView } from './hooks.ts';

/**
 * A widget as it will look on the home screen, drawn from the live states in its own theme at the size
 * a phone gives those cells (1 dp = 1 CSS px). With
 * `interactive`, its buttons work (they control the home, as the widget will).
 */
export function Preview({
  home,
  config,
  theme,
  size,
  interactive = false,
  onTap,
}: {
  home: Home;
  config: WidgetConfig;
  theme: WidgetTheme;
  size: CellSize;
  interactive?: boolean;
  /** Tapping the preview itself (when not interactive). */
  onTap?: () => void;
}) {
  const dark = useDarkMode();
  const [answer, setAnswer] = useState<{ text: string; at: number } | undefined>();
  const view = useLiveView(home, config, answer);
  const run = (action: Action) => {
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
  const style = previewStyle(theme, dark) as CSSProperties;
  return (
    <div className="preview" style={style} onClick={interactive ? undefined : onTap} role={onTap && !interactive ? 'button' : undefined}>
      {view ? (
        <WidgetView
          view={view}
          size={size}
          icon={iconPath}
          picture={(picture) => home.pictureUrl(picture)}
          {...(interactive ? { onAction: run } : {})}
        />
      ) : (
        <div className="preview-loading" style={{ width: cellDp(size).width, height: cellDp(size).height }} />
      )}
    </div>
  );
}
