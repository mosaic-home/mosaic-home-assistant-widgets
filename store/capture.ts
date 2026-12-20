/**
 * Screenshot capture for the store: drives the real app on an emulator against the test Home Assistant of the
 * chat app's harness (an invented home, port 8123), signed in as its non-admin user.
 *
 * The app shots go through the app's own screens. The home-screen shots place real widgets: the app's own
 * `HomeWidgets.pin()` is called through the WebView's DevTools socket (the same call the editor's Save makes) and
 * the launcher's "Add to home screen" sheet is confirmed. The launcher is reset before each home-screen shot so
 * every shot starts from an empty home screen, on a plain black wallpaper; the launcher's own search bar and
 * suggested apps (other products' marks) are painted black in the raw capture. Nothing of the app is retouched.
 *
 * Used by store.config.ts through the store tool's `capture android`; `ctx` is its Android capture context (only
 * the parts used here are typed). Needs a device with the Pixel launcher (a Google APIs emulator image).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import path from 'node:path';
import { widgetTheme, type LookId } from '../src/state/themes.ts';

type Query = string | RegExp;

interface UiNode {
  text: string;
  id: string;
  desc: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x: number;
  y: number;
}

export interface CaptureContext {
  W: number;
  H: number;
  target: string;
  state: Record<string, unknown>;
  shell(...args: string[]): string;
  adb(args: readonly string[], o?: { allowFail?: boolean }): string;
  screencap(): Buffer;
  nodes(): UiNode[];
  find(q: Query): UiNode | undefined;
  waitFor(q: Query, timeoutMs?: number): Promise<UiNode>;
  tap(q: Query, timeoutMs?: number): Promise<UiNode>;
  swipe(x1: number, y1: number, x2: number, y2: number, ms: number): void;
  sleep(ms: number): Promise<void>;
  waitForStill(o?: { timeoutMs?: number }): Promise<void>;
  wants(...ids: string[]): boolean;
  log(m: string): void;
}

const PKG = 'dev.mosaichome.widgets';
const LAUNCHER = 'com.google.android.apps.nexuslauncher';
const HA_PORT = '8123';
const DEVTOOLS_PORT = '9355';
/** The harness's token file; `HARNESS_TOKENS` overrides the default (the chat app's harness next to this repository). */
const TOKENS = process.env.HARNESS_TOKENS ?? path.resolve(import.meta.dirname, '../../mosaic-home-assistant-chat/harness/.tokens.json');
const STORE = import.meta.dirname;

// ------------------------------------------------------------------------------------------- helpers

async function waitUntil<T>(ctx: CaptureContext, what: string, probe: () => T | undefined, timeoutMs = 60_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const found = probe();
    if (found !== undefined) return found;
    await ctx.sleep(900);
  }
  throw new Error(`Timed out after ${timeoutMs} ms waiting for ${what}`);
}

function tapAt(ctx: CaptureContext, n: UiNode): void {
  ctx.shell('input', 'tap', String(n.x), String(n.y));
}

/** The screen is the app's own once the WebView's text is exposed (the first dump after a navigation is bare). */
const appScreen = (ctx: CaptureContext, q: Query, timeoutMs = 40_000): Promise<UiNode> => ctx.waitFor(q, timeoutMs);

async function settle(ctx: CaptureContext): Promise<void> {
  await ctx.waitForStill({ timeoutMs: 20_000 }).catch(() => ctx.log('screen kept changing; capturing anyway'));
}

// ------------------------------------------------------------------------------------------- PNG (for the masks)

interface Raster {
  width: number;
  height: number;
  rgb: Buffer;
}

function decodePng(buf: Buffer): Raster {
  let pos = 8;
  let width = 0;
  let height = 0;
  let channels = 4;
  const data: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8];
      const colour = body[9];
      if (depth !== 8 || (colour !== 6 && colour !== 2) || body[12] !== 0) throw new Error('Unsupported PNG (need 8-bit RGB or RGBA, not interlaced)');
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') data.push(body);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * 3);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? (line[i - channels] ?? 0) : 0;
      const b = prev[i] ?? 0;
      const c = i >= channels ? (prev[i - channels] ?? 0) : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = ((line[i] ?? 0) + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      out[(y * width + x) * 3] = line[x * channels] ?? 0;
      out[(y * width + x) * 3 + 1] = line[x * channels + 1] ?? 0;
      out[(y * width + x) * 3 + 2] = line[x * channels + 2] ?? 0;
    }
    prev = line;
  }
  return { width, height, rgb: out };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 255] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function encodePng({ width, height, rgb }: Raster): Buffer {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Saves the screen as `raw/<target>/<id>.png`, with the given rectangles painted black. */
async function save(ctx: CaptureContext, id: string, mask: UiNode[] = []): Promise<void> {
  if (!ctx.wants(id)) return;
  await ctx.sleep(1200);
  const image = decodePng(ctx.screencap());
  for (const r of mask) {
    for (let y = Math.max(0, r.y1 - 6); y < Math.min(image.height, r.y2 + 6); y++) {
      for (let x = Math.max(0, r.x1 - 6); x < Math.min(image.width, r.x2 + 6); x++) image.rgb.fill(0, (y * image.width + x) * 3, (y * image.width + x) * 3 + 3);
    }
  }
  const file = path.join(STORE, 'raw', ctx.target, `${id}.png`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, encodePng(image));
  ctx.log(`saved raw/${ctx.target}/${id}.png`);
}

// ------------------------------------------------------------------------------------------- the app

/** Evaluates an expression in the app's WebView over DevTools (port 9355, removed again). */
async function evaluate(ctx: CaptureContext, expression: string, timeoutMs = 60_000): Promise<unknown> {
  const pid = ctx.shell('pidof', PKG).trim();
  if (!pid) throw new Error('The app is not running');
  ctx.adb(['forward', `tcp:${DEVTOOLS_PORT}`, `localabstract:webview_devtools_remote_${pid}`]);
  try {
    const pages = (await (await fetch(`http://127.0.0.1:${DEVTOOLS_PORT}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const page = pages.find((p) => p.type === 'page') ?? pages[0];
    if (!page) throw new Error('No WebView page');
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No answer from the WebView')), timeoutMs);
      socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
      socket.onmessage = (event: MessageEvent) => {
        const message = JSON.parse(String(event.data)) as { id?: number; result?: { result?: { value?: unknown } }; error?: unknown };
        if (message.id !== 1) return;
        clearTimeout(timer);
        socket.close();
        resolve(message.result?.result?.value ?? message.error);
      };
    });
  } finally {
    ctx.adb(['forward', '--remove', `tcp:${DEVTOOLS_PORT}`], { allowFail: true });
  }
}

/** Signs in to the harness with its non-admin user's token. The token is typed in pieces and never printed. */
async function logIn(ctx: CaptureContext): Promise<void> {
  if (!ctx.find('Sign in')) return;
  const token = (JSON.parse(readFileSync(TOKENS, 'utf8')) as { stable: { alice: string } }).stable.alice;
  const fields = (): UiNode[] => {
    ctx.shell('uiautomator', 'dump', '/sdcard/window.xml');
    const xml = ctx.adb(['exec-out', 'cat', '/sdcard/window.xml'], { allowFail: true });
    return [...xml.matchAll(/<node [^>]*class="android\.widget\.EditText"[^>]*>/g)]
      .map(([tag]) => {
        const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = (/bounds="([^"]*)"/.exec(tag)?.[1]?.match(/\d+/g) ?? []).map(Number);
        return { text: '', id: '', desc: '', x1, y1, x2, y2, x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 };
      })
      .sort((a, b) => a.y - b.y);
  };
  const type = (text: string): void => void ctx.shell('input', 'text', `'${text.replace(/ /g, '%s')}'`);
  const hideKeyboard = async (): Promise<void> => {
    ctx.shell('input', 'keyevent', 'KEYCODE_BACK');
    await ctx.sleep(800);
  };
  if (ctx.find('Use a long-lived access token instead')) await ctx.tap('Use a long-lived access token instead');
  await ctx.sleep(800);
  const address = (await waitUntil(ctx, 'the address field', () => fields()[0]));
  tapAt(ctx, address);
  await ctx.sleep(500);
  type(`localhost:${HA_PORT}`);
  await hideKeyboard();
  const list = fields();
  const tokenField = list[list.length - 1];
  if (!tokenField) throw new Error('No token field');
  tapAt(ctx, tokenField);
  await ctx.sleep(500);
  for (let i = 0; i < token.length; i += 12) {
    type(token.slice(i, i + 12));
    await ctx.sleep(350);
  }
  await hideKeyboard();
  await ctx.tap('Sign in');
  await appScreen(ctx, 'Widgets', 60_000);
}

/** Display size per target; empty means the tool's own size for that class. */
const DISPLAY: Record<string, string> = {};

/** Apps of the emulator image that would show their icons or names on the home screen or in the launcher. */
const HIDE = [
  'com.android.vending', 'com.google.android.gm', 'com.google.android.apps.photos', 'com.google.android.youtube',
  'com.android.chrome', 'com.google.android.dialer', 'com.google.android.apps.messaging', 'com.google.android.googlequicksearchbox',
  'com.google.android.calendar', 'com.google.android.contacts', 'com.google.android.deskclock', 'com.google.android.apps.maps',
  'com.google.android.apps.docs', 'com.google.android.apps.youtube.music', 'com.google.android.apps.safetyhub',
  'com.google.android.apps.restore', 'com.google.android.apps.wellbeing', 'com.android.camera2',
];

/** Display size, black wallpaper, and the launcher's other apps out of the way. Safe to repeat. */
function setUp(ctx: CaptureContext): void {
  const size = DISPLAY[ctx.target];
  if (size && !ctx.shell('wm', 'size').includes(`Override size: ${size}`)) ctx.shell('wm', 'size', size);
  // A black wallpaper: widgets stand out and nothing of the launcher's own artwork shows.
  ctx.shell('cmd', 'wallpaper', 'set-dim-amount', '1');
  for (const pkg of HIDE) ctx.adb(['shell', 'pm', 'disable-user', '--user', '0', pkg], { allowFail: true });
}

export async function prepare(ctx: CaptureContext): Promise<void> {
  setUp(ctx);
  await ctx.sleep(3000);
  ctx.adb(['reverse', `tcp:${HA_PORT}`, `tcp:${HA_PORT}`]);
  await logIn(ctx);
  await toMain(ctx);
  await settle(ctx);
}

/** Back on the app's main page (top of the list), from wherever a shot left it. */
async function toMain(ctx: CaptureContext): Promise<void> {
  ctx.shell('am', 'start', '-n', `${PKG}/.MainActivity`);
  await ctx.sleep(1500);
  for (let i = 0; i < 3 && !ctx.find(/^(ADD A WIDGET|ADD ANOTHER|ON YOUR HOME SCREEN)$/); i++) {
    const back = ctx.find('Back');
    if (back) tapAt(ctx, back);
    await ctx.sleep(1200);
  }
  // Widgets left on the home screen by an earlier run put "On your home screen" above the list: empty the launcher.
  if (ctx.find('ON YOUR HOME SCREEN')) {
    ctx.shell('pm', 'clear', LAUNCHER);
    ctx.shell('cmd', 'wallpaper', 'set-dim-amount', '1');
    await ctx.sleep(3000);
    ctx.shell('am', 'start', '-n', `${PKG}/.MainActivity`);
    await ctx.sleep(2500);
  }
  await appScreen(ctx, 'ADD A WIDGET');
}

// ------------------------------------------------------------------------------------------- app shots

export async function gallery(ctx: CaptureContext): Promise<void> {
  setUp(ctx);
  await toMain(ctx);
  await settle(ctx);
  // A phone shows the top of the list; the tablets' taller pages would reach the media and camera previews there.
  if (ctx.target === 'phone') {
    await save(ctx, '03-gallery');
    return;
  }
  // Scroll to the previews that show no media, camera picture or demo content, with a card row at the top.
  const card = () => ctx.nodes().find((n) => /^Doors and windows All closed/.test(n.text) && n.y2 - n.y1 > 200);
  const H = 2160;
  for (let i = 0; i < 16 && !card(); i++) {
    ctx.swipe(ctx.W / 2, H * 0.8, ctx.W / 2, H * 0.3, 1400);
    await ctx.sleep(700);
  }
  const row = card();
  if (!row) throw new Error('the gallery card "Doors and windows" was not found');
  const lift = row.y1 - 150;
  if (lift > 40) {
    ctx.swipe(ctx.W / 2, H * 0.8, ctx.W / 2, H * 0.8 - lift, 1400);
    await ctx.sleep(900);
  }
  await settle(ctx);
  await save(ctx, '03-gallery');
}

/** The editor of a new Thermostat widget: the live preview with its size choices, then the options. */
export async function editor(ctx: CaptureContext): Promise<void> {
  setUp(ctx);
  await toMain(ctx);
  // The gallery shot leaves the list scrolled down: back to the top.
  for (let i = 0; i < 8; i++) ctx.swipe(ctx.W / 2, 400, ctx.W / 2, 1500, 500);
  await ctx.sleep(800);
  await ctx.tap(/^Bedroom Thermostat Heating/);
  await appScreen(ctx, 'Preview size');
  // A wider preview, so the entity's name fits.
  await ctx.tap('4×2');
  await settle(ctx);
  await save(ctx, '04-editor');
  await ctx.tap('Back');
}

/** Settings with "Live while the screen is on" turned on (and off again afterwards). */
export async function live(ctx: CaptureContext): Promise<void> {
  setUp(ctx);
  await toMain(ctx);
  await ctx.tap('Settings');
  const row = await appScreen(ctx, 'Live while the screen is on');
  const toggle = ctx.nodes().filter((n) => /Switch|ToggleButton/.test(n.desc) || (n.y1 <= row.y && n.y2 >= row.y && n.x1 > ctx.W * 0.6 && n.x2 > n.x1))[0];
  tapAt(ctx, toggle ?? { ...row, x: Math.round(ctx.W * 0.9) });
  await ctx.sleep(2500);
  await settle(ctx);
  await save(ctx, '05-live');
  tapAt(ctx, toggle ?? { ...row, x: Math.round(ctx.W * 0.9) });
  await ctx.sleep(1500);
  await ctx.tap('Back');
}

// ------------------------------------------------------------------------------------------- home screen

interface Placed {
  type: string;
  entities?: string[];
  /** Shown in place of the entity's own name. */
  name?: string;
  options?: Record<string, string | number | boolean>;
  look?: LookId;
  accent?: string;
  corners?: 'system' | 'sharp' | 'small' | 'medium' | 'round';
}

/**
 * First home screen: the phone's own colours and corners, widgets in many sizes (1×1 to 4×2). Everyday widgets only:
 * the pictures never suggest that a home has, or should have, a particular device.
 */
const HOME: Placed[] = [
  { type: 'weather', entities: ['weather.demo_weather_south'], name: 'Weather' },
  { type: 'group', entities: ['light.kitchen_light', 'light.ceiling_lights', 'sensor.outside_temperature', 'sensor.outside_humidity'], name: 'Downstairs' },
  { type: 'switch', entities: ['switch.coffee_maker'], name: 'Coffee' },
  { type: 'button', entities: ['button.push'], name: 'Evening' },
  { type: 'light', entities: ['light.living_room_rgbww_lights'], name: 'Living room' },
  { type: 'fan', entities: ['fan.living_room_fan'], name: 'Fan' },
  { type: 'todo', entities: ['todo.shopping_list'] },
  { type: 'people', entities: ['person.alice', 'person.sam', 'person.robin'] },
];

/** A second home screen in other looks: themes, accents and corners. */
const COLOURS: Placed[] = [
  { type: 'todo', entities: ['todo.shopping_list'], look: 'midnight', accent: 'teal', corners: 'round' },
  { type: 'graph', entities: ['sensor.living_room_temperature'], options: { hours: '3' }, name: 'Living room', look: 'nightstand', accent: 'amber', corners: 'small' },
  { type: 'people', entities: ['person.alice', 'person.sam', 'person.robin'], look: 'daylight', accent: 'coral', corners: 'medium' },
  { type: 'lights-on', look: 'contrast', accent: 'default', corners: 'sharp' },
  { type: 'weather', entities: ['weather.demo_weather_south'], name: 'Weather', look: 'midnight', accent: 'sky', corners: 'round' },
];

async function pin(ctx: CaptureContext, w: Placed): Promise<void> {
  ctx.shell('am', 'start', '-n', `${PKG}/.MainActivity`);
  await ctx.sleep(1800);
  const theme = widgetTheme(w.look ?? 'system', (w.accent ?? 'default') as 'default', w.corners ?? 'system', 1);
  const config = { type: w.type, entities: w.entities ?? [], ...(w.name ? { name: w.name } : {}), options: w.options ?? {} };
  const call = evaluate(ctx, `Capacitor.Plugins.HomeWidgets.pin(${JSON.stringify({ config, theme })})`, 20_000).catch(() => undefined);
  const add = await waitUntil(ctx, 'the launcher\'s "Add to home screen"', () => ctx.find(/^Add to home screen$/), 20_000);
  tapAt(ctx, add);
  await call;
  await ctx.sleep(2200);
}

/** The painted-black parts: the launcher's search bar and suggested apps. */
function launcherChrome(ctx: CaptureContext): UiNode[] {
  // The whole hotseat band above the navigation bar's gesture pill.
  const hotseat = ctx.nodes().find((n) => /:id\/hotseat$/.test(n.id) && n.x2 > n.x1);
  if (!hotseat) throw new Error('The launcher shows no hotseat to cover');
  return [{ ...hotseat, y2: hotseat.y2 - 20 }];
}

async function homeWith(ctx: CaptureContext, id: string, list: Placed[]): Promise<void> {
  if (!ctx.wants(id)) return;
  setUp(ctx);
  ctx.shell('pm', 'clear', LAUNCHER);
  ctx.shell('cmd', 'wallpaper', 'set-dim-amount', '1');
  await ctx.sleep(1500);
  for (const w of list) await pin(ctx, w);
  // Refresh every widget (the app must be in front) so they all show the home's current state.
  ctx.shell('am', 'start', '-n', `${PKG}/.MainActivity`);
  await ctx.sleep(2000);
  await evaluate(ctx, 'Capacitor.Plugins.HomeWidgets.refresh({})', 30_000).catch(() => undefined);
  await ctx.sleep(1500);
  ctx.shell('input', 'keyevent', 'KEYCODE_HOME');
  await waitUntil(ctx, 'the home screen', () => ctx.find(/hotseat$/), 30_000);
  await ctx.sleep(6000);
  await save(ctx, id, launcherChrome(ctx));
}

/** The phone's shorter display holds fewer widgets on one page, and its short 1×1 cells clip a second line of text. */
export const home = (ctx: CaptureContext): Promise<void> => homeWith(ctx, '01-home', ctx.target === 'phone' ? HOME.slice(0, 6) : HOME);
export const colours = (ctx: CaptureContext): Promise<void> => homeWith(ctx, '02-colours', COLOURS);
