import { homeWidgets, type PlacedWidget, type WidgetPalette } from '@mosaic-home/capacitor-ha-widgets';
import { launcherGrid, widgetType, type LauncherGrid } from '@mosaic-home/ha-widgets';
import { Observable } from './observable.ts';

/** What the app knows about how this phone's launcher draws widgets, so previews match the home screen. */
export interface Launcher {
  /** The launcher's widget corner radius in dp ("Phone" corners). */
  cornerRadius: number;
  /** The radius for containers inside a widget, in dp. */
  innerRadius: number;
  /** The launcher's grid, worked out from placed widgets; null until there are some (previews use Android's reference grid). */
  grid: LauncherGrid | null;
  /** Android 12+: the phone's palette (Material You), for "Match phone" previews. */
  palette?: { light: Partial<WidgetPalette>; dark: Partial<WidgetPalette> } | undefined;
}

export const launcher = new Observable<Launcher>({ cornerRadius: 16, innerRadius: 8, grid: null });

/**
 * The launcher's grid from the sizes it reports for placed widgets, each taken at its type's usual size in
 * cells (widgets people resized pull the fit only a little: it is a least-squares line over all of them).
 */
export function gridFromPlaced(placed: PlacedWidget[]): LauncherGrid | null {
  const samples = placed.flatMap((widget) => {
    const type = widgetType(widget.config?.type ?? widget.type ?? '');
    return type && widget.width > 0 && widget.height > 0 ? [{ cells: type.size, dp: { width: widget.width, height: widget.height } }] : [];
  });
  return launcherGrid(samples);
}

/** Reads the launcher's corners and works out its grid; keeps the last grid when no widget is placed. */
export async function loadLauncher(placed: PlacedWidget[]): Promise<void> {
  const info = await homeWidgets.launcher().catch(() => null);
  const grid = gridFromPlaced(placed) ?? launcher.get().grid;
  const last = launcher.get();
  launcher.set({ cornerRadius: info?.cornerRadius ?? last.cornerRadius, innerRadius: info?.innerRadius ?? last.innerRadius, grid, palette: info?.palette ?? last.palette });
}
