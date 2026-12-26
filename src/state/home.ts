import {
  HaConnection,
  TokenManager,
  candidateUrls,
  getCloudStatus,
  getConfig,
  getHistory,
  isHaError,
  isLocalUrl,
  listAreas,
  listRegistryEntities,
  resolveReachableUrl,
  type ConnectionState,
  type HaConfig,
  type ReachableUrl,
  type Tokens,
} from '@mosaic-home/ha-client';
import { capacitorHttp, storeTokens } from '@mosaic-home/capacitor-home-assistant';
import { homeWidgets } from '@mosaic-home/capacitor-ha-widgets';
import { needsFor, type Action, type EntityState, type TemplateListeners, type TemplateResult, type WidgetConfig, type WidgetContext, type WidgetData } from '@mosaic-home/ha-widgets';
import { OAUTH_CLIENT } from '../config.ts';
import { saveAccount, type Account, type InstanceUrls } from './account.ts';
import { encryptedUrls } from './https.ts';
import { Observable } from './observable.ts';
import { ChangeBatcher, changedEntityIds } from './widgetSync.ts';

export interface HomeState {
  connection: ConnectionState;
  route: ReachableUrl | null;
  config: HaConfig | null;
  /** Every entity's live state, by entity id; null until loaded. */
  states: Record<string, EntityState> | null;
  /** Area name of each entity that has one (directly or through its device). */
  areas: Record<string, string>;
  /** Every address saved for this account. */
  urls: InstanceUrls;
}

interface Compressed {
  s?: string;
  a?: Record<string, unknown>;
  lc?: number;
  lu?: number;
}

/** "°C" or "°F", Home Assistant's temperature unit. */
export function temperatureUnit(config: HaConfig | null): string {
  return config?.unit_system?.temperature || '°C';
}

/** Home Assistant's length unit ("km" or "mi"), for distances; undefined until its config is read. */
export function lengthUnit(config: HaConfig | null): string | undefined {
  return config?.unit_system?.length || undefined;
}

/** What previews and home-screen widgets know of Home Assistant's units. */
export function unitsOf(config: HaConfig | null): { temperatureUnit: string; lengthUnit?: string } {
  const length = lengthUnit(config);
  return { temperatureUnit: temperatureUnit(config), ...(length ? { lengthUnit: length } : {}) };
}

/**
 * The signed-in Home Assistant: the connection (address choice, token refresh, reconnects), every
 * entity's live state for the widget previews, and what the home-screen widgets need to run on
 * their own.
 */
export class Home {
  readonly account: Account;
  readonly connection: HaConnection;
  readonly tokens: TokenManager;
  readonly state: Observable<HomeState>;
  private urls: InstanceUrls;
  /** Set by stop(): this sign-in saves nothing any more, so it cannot overwrite the one that replaced it. */
  private stopped = false;
  private readonly wrongServers = new Set<string>();
  private unsubscribeStates: (() => Promise<void>) | null = null;
  private readonly cache = new Map<string, { at: number; value: unknown }>();
  private readonly stops: (() => void)[] = [];
  /** Entity changes the app sees, passed on to the home-screen widgets while it is open. */
  private readonly widgetChanges = new ChangeBatcher((ids) => homeWidgets.statesChanged(ids));

  constructor(account: Account, tokens: Tokens) {
    this.account = account;
    this.urls = account.urls;
    this.state = new Observable<HomeState>({ connection: { status: 'idle' }, route: null, config: null, states: null, areas: {}, urls: account.urls });
    this.tokens = new TokenManager({
      http: capacitorHttp,
      client: OAUTH_CLIENT,
      tokens,
      baseUrl: () => this.state.get().route?.url ?? this.urls.setup ?? '',
      onTokens: (fresh) => {
        if (!this.stopped) void storeTokens(account.id, fresh).catch(() => undefined);
      },
      trustAuthFailure: (url) => this.trustAuthFailure(url),
      onUntrustedAuthFailure: (url) => this.wrongServers.add(url),
    });
    this.connection = new HaConnection({
      resolveUrl: () => this.resolveUrl(),
      accessToken: (force) => this.tokens.accessToken(force),
      trustAuthFailure: (url) => this.trustAuthFailure(url),
      onUntrustedAuthFailure: (url) => this.wrongServers.add(url),
    });
    this.stops.push(this.connection.onState((connection) => this.onConnection(connection)));
  }

  start(): void {
    this.syncWidgets();
    this.connection.start();
  }

  stop(): void {
    this.stopped = true;
    for (const stop of this.stops) stop();
    this.widgetChanges.stop();
    void this.unsubscribeStates?.().catch(() => undefined);
    this.connection.stop();
  }

  onResume(): void {
    const status = this.connection.state.status;
    if (status === 'waiting' || status === 'idle') this.connection.reconnectNow();
    else if (status === 'ready') void this.connection.checkAlive();
  }

  /** A rejected login only means "signed out" where no other Home Assistant could be answering. */
  private trustAuthFailure(url: string): boolean {
    if (!isLocalUrl(url)) return true;
    return candidateUrls(this.urls).filter((c) => c.url !== url && !this.wrongServers.has(c.url)).length === 0;
  }

  private async resolveUrl(): Promise<string> {
    const all = candidateUrls(this.urls);
    const usable = all.filter((c) => !this.wrongServers.has(c.url));
    const route = await resolveReachableUrl(capacitorHttp, usable.length ? usable : all);
    this.state.update((s) => ({ ...s, route }));
    return route.url;
  }

  get baseUrl(): string | null {
    return this.connection.baseUrl;
  }

  private onConnection(connection: ConnectionState): void {
    this.state.update((s) => ({ ...s, connection }));
    if (connection.status === 'ready') void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    const conn = this.connection;
    try {
      const config = await getConfig(conn);
      this.state.update((s) => ({ ...s, config }));
      const urls: InstanceUrls = {
        ...this.urls,
        internal: config.internal_url ?? this.urls.internal ?? null,
        external: config.external_url ?? this.urls.external ?? null,
      };
      const cloud = await getCloudStatus(conn).catch(() => null);
      if (cloud?.logged_in && cloud.remote_enabled && cloud.remote_domain) urls.cloud = `https://${cloud.remote_domain}`;
      if (this.stopped) return;
      this.urls = this.account.secureOnly ? encryptedUrls(urls) : urls;
      this.state.update((s) => ({ ...s, urls: this.urls }));
      saveAccount({ ...this.account, urls: this.urls, instanceName: config.location_name });
      this.syncWidgets();
    } catch {
      // The previews work without it.
    }
    void this.followStates();
    void this.loadAreas();
  }

  /** Tells the home-screen widgets which Home Assistant to use and where to find it. */
  syncWidgets(): void {
    void homeWidgets
      .setAccount({
        accountId: this.account.id,
        urls: candidateUrls(this.urls).map((c) => c.url),
        clientId: OAUTH_CLIENT.clientId,
        ...unitsOf(this.state.get().config),
      })
      .catch(() => undefined);
  }

  /** Every entity's state, kept live with Home Assistant's compressed state stream. */
  private async followStates(): Promise<void> {
    await this.unsubscribeStates?.().catch(() => undefined);
    const states = new Map<string, EntityState>();
    const iso = (seconds: number | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : undefined);
    try {
      this.unsubscribeStates = await this.connection.subscribe<{
        a?: Record<string, Compressed>;
        c?: Record<string, { '+'?: Compressed; '-'?: { a?: string[] } }>;
        r?: string[];
      }>({ type: 'subscribe_entities' }, (event) => {
        // Home-screen widgets showing these entities redraw (the first event, every entity, brings them all up to date).
        this.widgetChanges.add(changedEntityIds(event));
        for (const [id, full] of Object.entries(event.a ?? {})) {
          states.set(id, { entity_id: id, state: full.s ?? 'unknown', attributes: full.a ?? {}, last_changed: iso(full.lc), last_updated: iso(full.lu ?? full.lc) });
        }
        for (const [id, change] of Object.entries(event.c ?? {})) {
          const current = states.get(id);
          if (!current) continue;
          const removed = new Set(change['-']?.a ?? []);
          const attributes = Object.fromEntries(Object.entries({ ...current.attributes, ...(change['+']?.a ?? {}) }).filter(([key]) => !removed.has(key)));
          states.set(id, {
            ...current,
            state: change['+']?.s ?? current.state,
            attributes,
            last_changed: change['+']?.lc ? iso(change['+'].lc) : current.last_changed,
            last_updated: change['+']?.lu ? iso(change['+'].lu) : current.last_updated,
          });
        }
        for (const id of event.r ?? []) states.delete(id);
        this.state.update((s) => ({ ...s, states: Object.fromEntries(states) }));
      });
    } catch {
      this.state.update((s) => ({ ...s, states: s.states ?? {} }));
    }
  }

  private async loadAreas(): Promise<void> {
    try {
      const [areas, entities] = await Promise.all([listAreas(this.connection), listRegistryEntities(this.connection)]);
      const names = new Map(areas.map((a) => [a.area_id, a.name]));
      const byEntity: Record<string, string> = {};
      for (const entity of entities) {
        const area = entity.areaId ? names.get(entity.areaId) : undefined;
        if (area) byEntity[entity.entityId] = area;
      }
      this.state.update((s) => ({ ...s, areas: byEntity }));
    } catch {
      // Area names are a nicety in the entity picker.
    }
  }

  context(): WidgetContext {
    return { now: Date.now(), locale: navigator.language || 'en-GB', ...unitsOf(this.state.get().config) };
  }

  /** What a widget needs, from the live states and (cached for a minute) history and service answers. */
  async dataFor(config: WidgetConfig, answer?: { text: string; at: number }): Promise<WidgetData> {
    const states = this.state.get().states ?? {};
    const data: WidgetData = { states: {}, domains: {}, history: {}, responses: {} };
    const context = this.context();
    await Promise.all(
      needsFor(config, context).map(async (need) => {
        switch (need.kind) {
          case 'state':
            data.states[need.entityId] = states[need.entityId] ?? null;
            break;
          case 'domain':
            data.domains![need.domain] = Object.values(states).filter((s) => s.entity_id.startsWith(`${need.domain}.`));
            break;
          case 'history': {
            const points = await this.cached(`history:${need.entityId}:${need.hours}`, async () => {
              const result = await getHistory(this.connection, [need.entityId], new Date(Date.now() - need.hours * 3_600_000));
              return (result[need.entityId] ?? []).map((p) => [p.at, String(p.value)] as [number, string]);
            }).catch(() => []);
            data.history![need.entityId] = points;
            break;
          }
          case 'service': {
            const response = await this.cached(`service:${need.domain}.${need.service}:${JSON.stringify(need.data)}`, async () => {
              const result = await this.connection.command<{ response?: unknown }>({
                type: 'call_service',
                domain: need.domain,
                service: need.service,
                service_data: need.data,
                return_response: true,
              });
              return result.response ?? null;
            }).catch(() => undefined);
            if (response !== undefined) data.responses![need.id] = response;
            break;
          }
          case 'answer':
            if (answer) data.responses!.answer = answer;
            break;
          case 'template':
            data.responses![need.id] = await this.renderTemplate(need.template);
            break;
        }
      }),
    );
    return data;
  }

  private readonly rendered = new Map<string, { at: number; result: Promise<TemplateResult> }>();

  /**
   * A template rendered by Home Assistant exactly as written: its first result over the WebSocket's
   * `render_template` subscription, which is then closed. Previews ask again whenever states change, so the text
   * stays live; the same template asked within 1.5 s (typing, several previews) shares one render.
   */
  renderTemplate(template: string): Promise<TemplateResult> {
    const hit = this.rendered.get(template);
    if (hit && Date.now() - hit.at < 1500) return hit.result;
    const result = new Promise<TemplateResult>((resolve) => {
      let done = false;
      let stop: ((options?: { cancel?: boolean }) => Promise<void>) | undefined;
      const finish = (value: TemplateResult): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(value);
        void stop?.({ cancel: true });
      };
      const timer = setTimeout(() => finish({ error: 'Home Assistant took too long', failed: true }), 10_000);
      this.connection
        .subscribe<{ result?: unknown; error?: string; listeners?: Partial<TemplateListeners> }>(
          { type: 'render_template', template, report_errors: true, timeout: 5 },
          (event) => {
            if (typeof event.error === 'string') {
              finish({ error: event.error });
              return;
            }
            const text = event.result === undefined || event.result === null ? '' : typeof event.result === 'string' ? event.result : typeof event.result === 'object' ? JSON.stringify(event.result) : String(event.result);
            const l = event.listeners;
            // What the template reads, so the home screen redraws it only when those change.
            const listeners: TemplateListeners | undefined = l
              ? { entities: Array.isArray(l.entities) ? l.entities : [], domains: Array.isArray(l.domains) ? l.domains : [], all: l.all === true, time: l.time === true }
              : undefined;
            finish(listeners ? { text, listeners } : { text });
          },
          { persistent: false },
        )
        .then((unsubscribe) => {
          stop = unsubscribe;
          if (done) void unsubscribe({ cancel: true });
        })
        // Only "template_error" is about the template; anything else is Home Assistant failing the request.
        .catch((error: unknown) =>
          finish({ error: error instanceof Error ? error.message : String(error), ...(isHaError(error) && error.code === 'template_error' ? {} : { failed: true }) }),
        );
    });
    this.rendered.set(template, { at: Date.now(), result });
    return result;
  }

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < 60_000) return hit.value as T;
    const value = await load();
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  /** Forgets cached history and service answers, so previews show fresh ones. */
  clearCache(): void {
    this.cache.clear();
  }

  /** Runs a widget's action from a preview: a service call, or a question to the assistant. */
  async run(action: Action): Promise<string | null> {
    if (action.kind === 'service') {
      // A call chosen from what a widget showed is made only while that is still so; the preview already draws the live state.
      const states = this.state.get().states ?? {};
      const changed = action.expect?.some(({ entity_id, state }) => {
        const live = states[entity_id]?.state;
        return live === undefined || live === 'unavailable' || live === 'unknown' || live !== state;
      });
      if (changed) return null;
      await this.connection.command({ type: 'call_service', domain: action.domain, service: action.service, service_data: action.data ?? {} });
      this.clearCache();
      return null;
    }
    if (action.kind === 'assist') {
      const result = await this.connection.command<{ response?: { speech?: { plain?: { speech?: string } } } }>({
        type: 'conversation/process',
        text: action.text,
      });
      return result.response?.speech?.plain?.speech ?? 'Done';
    }
    return null;
  }

  /** A picture a preview can load: a camera's own tokenised URL, or a Home Assistant path made absolute. */
  pictureUrl(picture: { kind: 'camera'; entityId: string } | { kind: 'url'; url: string }): string | null {
    const base = this.baseUrl;
    if (!base) return null;
    if (picture.kind === 'camera') {
      const own = this.state.get().states?.[picture.entityId]?.attributes.entity_picture;
      return typeof own === 'string' ? new URL(own, base).toString() : null;
    }
    return new URL(picture.url, base).toString();
  }
}
