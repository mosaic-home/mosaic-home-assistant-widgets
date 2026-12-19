/**
 * While the app is open, its live connection tells the home-screen widgets which entities changed, so they
 * redraw within a moment instead of at the next background refresh. Changes are gathered for a short while and
 * sent together.
 */

/** One event of Home Assistant's `subscribe_entities` stream: added, changed and removed entities. */
export interface EntitiesEvent {
  a?: Record<string, unknown>;
  c?: Record<string, unknown>;
  r?: string[];
}

/** The entity ids an event names, each once, in the order they appear. */
export function changedEntityIds(event: EntitiesEvent): string[] {
  const ids = new Set<string>();
  for (const id of Object.keys(event.a ?? {})) ids.add(id);
  for (const id of Object.keys(event.c ?? {})) ids.add(id);
  for (const id of event.r ?? []) ids.add(id);
  return [...ids];
}

type Timer = ReturnType<typeof setTimeout>;

/**
 * Gathers entity ids and hands them on in one call, `delayMs` after the first of a batch; a send still running
 * holds the next batch until it is done, so calls never overlap.
 */
export class ChangeBatcher {
  private readonly pending = new Set<string>();
  private timer: Timer | null = null;
  private sending = false;
  private stopped = false;
  private readonly send: (ids: string[]) => Promise<unknown>;
  private readonly delayMs: number;

  constructor(send: (ids: string[]) => Promise<unknown>, delayMs = 250) {
    this.send = send;
    this.delayMs = delayMs;
  }

  add(ids: Iterable<string>): void {
    if (this.stopped) return;
    for (const id of ids) this.pending.add(id);
    this.arm();
  }

  private arm(): void {
    if (this.timer || this.sending || this.pending.size === 0 || this.stopped) return;
    this.timer = setTimeout(() => void this.flush(), this.delayMs);
  }

  private async flush(): Promise<void> {
    this.timer = null;
    if (this.stopped || this.pending.size === 0) return;
    const ids = [...this.pending];
    this.pending.clear();
    this.sending = true;
    try {
      await this.send(ids);
    } catch {
      // The widgets catch up at their next refresh.
    } finally {
      this.sending = false;
      this.arm();
    }
  }

  /** Drops what is waiting and sends nothing more. */
  stop(): void {
    this.stopped = true;
    this.pending.clear();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
