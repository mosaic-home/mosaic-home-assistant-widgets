/**
 * Screenshot capture for the store: drives the real app on an emulator against the test Home Assistant of the
 * chat app's harness (an invented home, port 8123), signed in as its non-admin user.
 *
 * The app shots go through the app's own screens. The home-screen shots place real widgets: the app's own
 * `HomeWidgets.pin()` is called through the WebView's DevTools socket (the same call the editor's Save makes) and
 * the launcher's "Add to home screen" sheet is confirmed. The launcher is reset before each home-screen shot so
 * every shot starts from an empty home screen; each widget is then resized with the launcher's own handles so the
 * page is full. The wallpaper is a plain gradient drawn here; the launcher's search bar and suggested apps (other
 * products' marks) are covered with it in the raw capture, with a plain dock drawn in their place. Nothing of the app
 * is retouched.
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

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A pill (or circle) of translucent white, with soft edges: a plain stand-in for the launcher's dock. */
function paintShape(image: Raster, { x1, y1, x2, y2 }: Box): void {
  const r = (y2 - y1) / 2;
  for (let y = Math.floor(y1); y < y2; y++) {
    for (let x = Math.floor(x1); x < x2; x++) {
      const nearest = Math.min(Math.max(x + 0.5, x1 + r), x2 - r);
      const cover = Math.min(1, Math.max(0, r - Math.hypot(x + 0.5 - nearest, y + 0.5 - (y1 + r)) + 0.5)) * 0.14;
      for (let c = 0; c < 3; c++) {
        const i = (y * image.width + x) * 3 + c;
        image.rgb[i] = Math.round((image.rgb[i] ?? 0) * (1 - cover) + 255 * cover);
      }
    }
  }
}

/** Saves the screen as `raw/<target>/<id>.png`, with the given rectangles covered by the wallpaper beside them. */
async function save(ctx: CaptureContext, id: string, mask: UiNode[] = [], dock: Box[] = []): Promise<void> {
  if (!ctx.wants(id)) return;
  await ctx.sleep(1200);
  const image = decodePng(ctx.screencap());
  for (const r of mask) {
    for (let y = Math.max(0, r.y1 - 6); y < Math.min(image.height, r.y2 + 6); y++) {
      // The wallpaper has one colour per row: the screen's left edge shows it.
      const edge = Buffer.from(image.rgb.subarray(y * image.width * 3, y * image.width * 3 + 3));
      for (let x = Math.max(0, r.x1 - 6); x < Math.min(image.width, r.x2 + 6); x++) edge.copy(image.rgb, (y * image.width + x) * 3);
    }
  }
  for (const shape of dock) paintShape(image, shape);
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

/** The display density in effect (the store tool's, per target). */
const density = (ctx: CaptureContext): string | undefined => /Override density: (\d+)/.exec(ctx.shell('wm', 'density'))?.[1];

/** Apps of the emulator image that would show their icons or names on the home screen or in the launcher. */
const HIDE = [
  'com.android.vending', 'com.google.android.gm', 'com.google.android.apps.photos', 'com.google.android.youtube',
  'com.android.chrome', 'com.google.android.dialer', 'com.google.android.apps.messaging', 'com.google.android.googlequicksearchbox',
  'com.google.android.calendar', 'com.google.android.contacts', 'com.google.android.deskclock', 'com.google.android.apps.maps',
  'com.google.android.apps.docs', 'com.google.android.apps.youtube.music', 'com.google.android.apps.safetyhub',
  'com.google.android.apps.restore', 'com.google.android.apps.wellbeing', 'com.android.camera2',
];

/** The wallpaper: a vertical gradient from a muted blue to the app's own near-black. Set through the system's cropper. */
async function setWallpaper(ctx: CaptureContext): Promise<void> {
  const [width, height] = [ctx.W, ctx.H];
  const [top, bottom] = [[0x2f, 0x45, 0x7c], [0x12, 0x15, 0x20]] as const;
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    const row = [0, 1, 2].map((c) => Math.round((top[c] ?? 0) + (((bottom[c] ?? 0) - (top[c] ?? 0)) * y) / (height - 1)));
    for (let x = 0; x < width; x++) rgb.set(row, (y * width + x) * 3);
  }
  const name = `wallpaper-${ctx.target}.png`;
  const file = path.join(STORE, 'raw', name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, encodePng({ width, height, rgb }));
  ctx.adb(['push', file, `/sdcard/Pictures/${name}`]);
  ctx.shell('am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', `file:///sdcard/Pictures/${name}`);
  const images = 'content://media/external/images/media';
  const id = await waitUntil(ctx, 'the wallpaper in the media store', () =>
    ctx.shell('content', 'query', '--uri', images, '--projection', '_id:_display_name').split('\n').find((line) => line.includes(name))?.match(/_id=(\d+)/)?.[1]);
  ctx.shell('am', 'start', '-a', 'android.service.wallpaper.CROP_AND_SET_WALLPAPER', '-d', `${images}/${id}`, '-t', 'image/png',
    '--grant-read-uri-permission', '-n', 'com.android.wallpapercropper/.WallpaperCropActivity');
  await ctx.tap(/^set wallpaper$/i, 20_000);
  await ctx.sleep(4000);
}

/** Display size, undimmed wallpaper, and the launcher's other apps out of the way. Safe to repeat. */
function setUp(ctx: CaptureContext): void {
  const size = DISPLAY[ctx.target];
  if (size && !ctx.shell('wm', 'size').includes(`Override size: ${size}`)) ctx.shell('wm', 'size', size);
  ctx.shell('cmd', 'wallpaper', 'set-dim-amount', '0');
  for (const pkg of HIDE) ctx.adb(['shell', 'pm', 'disable-user', '--user', '0', pkg], { allowFail: true });
}

export async function prepare(ctx: CaptureContext): Promise<void> {
  setUp(ctx);
  await ctx.sleep(3000);
  await setWallpaper(ctx);
  ctx.shell('am', 'start', '-n', `${PKG}/.MainActivity`);
  await appScreen(ctx, /^(Sign in|Widgets)$/);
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
    ctx.shell('cmd', 'wallpaper', 'set-dim-amount', '0');
    await ctx.sleep(3000);
    ctx.shell('am', 'start', '-n', `${PKG}/.MainActivity`);
    await ctx.sleep(2500);
  }
  await appScreen(ctx, 'ADD A WIDGET');
}

// ------------------------------------------------------------------------------------------- app shots

export async function gallery(ctx: CaptureContext): Promise<void> {
  setUp(ctx);
  // The 10-inch page is tall enough to reach the camera's preview, a picture that isn't ours: show it larger.
  const before = density(ctx);
  if (ctx.target === 'tablet-10') ctx.shell('wm', 'density', '432');
  await toMain(ctx);
  await settle(ctx);
  await save(ctx, '03-gallery');
  if (before) ctx.shell('wm', 'density', before);
}

/** The editor of a new Thermostat widget: the live preview with its size choices, then the options. */
export async function editor(ctx: CaptureContext): Promise<void> {
  setUp(ctx);
  await toMain(ctx);
  // The gallery shot leaves the list scrolled down: back to the top.
  for (let i = 0; i < 8; i++) ctx.swipe(ctx.W / 2, 400, ctx.W / 2, 1500, 500);
  await ctx.sleep(800);
  await ctx.tap(/Room temperature and target/);
  await appScreen(ctx, '4×2');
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
  /** Launcher cells it arrives in and cells it is resized to; without it the widget keeps its own default size. */
  size?: { from: [number, number]; to: [number, number] };
}

const PEOPLE = ['person.alice', 'person.sam', 'person.robin'];
const weather = (columns: number): Placed => ({ type: 'weather', entities: ['weather.demo_weather_south'], name: 'Weather', size: { from: [4, 2], to: [columns, 2] } });
const downstairs: Placed = { type: 'group', entities: ['light.kitchen_light', 'light.ceiling_lights', 'sensor.outside_temperature', 'sensor.outside_humidity'], name: 'Downstairs' };
const light = (columns: number): Placed => ({ type: 'light', entities: ['light.living_room_rgbww_lights'], name: 'Living room', size: { from: [2, 1], to: [columns, 1] } });
const timer: Placed = { type: 'timer', entities: ['timer.oven'], name: 'Oven' };
const fan: Placed = { type: 'fan', entities: ['fan.living_room_fan'], name: 'Fan' };
const people: Placed = { type: 'people', entities: PEOPLE };
const todo: Placed = { type: 'todo', entities: ['todo.shopping_list'] };
const graph: Placed = { type: 'graph', entities: ['sensor.living_room_temperature'], options: { hours: '3' }, name: 'Living room' };

/**
 * First home screen: the phone's own colours and corners, widgets in many sizes, filling the page (a phone has 5
 * columns and 5 rows, a tablet 6 columns). Everyday widgets only: the pictures never suggest that a home has, or
 * should have, a particular device. The launcher fills free cells from the top left, so the order is the layout.
 */
const HOME = {
  phone: [weather(5), downstairs, people, light(3), timer],
  tablet: [weather(6), downstairs, { ...people, size: { from: [2, 2], to: [3, 2] } }, light(2), timer, fan],
} satisfies Record<string, Placed[]>;

/** A second home screen in other looks: themes, accents and corners. */
const COLOURS = {
  phone: [
    { ...graph, look: 'nightstand', accent: 'amber', corners: 'small', size: { from: [2, 2], to: [3, 2] } },
    { ...people, look: 'daylight', accent: 'coral', corners: 'medium' },
    { ...todo, look: 'midnight', accent: 'teal', corners: 'round' },
    { ...downstairs, look: 'midnight', accent: 'sky', corners: 'round' },
    { ...light(3), look: 'contrast', accent: 'default', corners: 'sharp' },
    { ...timer, look: 'daylight', accent: 'teal', corners: 'round' },
  ],
  tablet: [
    { ...todo, look: 'midnight', accent: 'teal', corners: 'round' },
    { ...graph, look: 'nightstand', accent: 'amber', corners: 'small' },
    { ...people, look: 'daylight', accent: 'coral', corners: 'medium' },
    { type: 'lights-on', look: 'contrast', accent: 'default', corners: 'sharp' },
    { ...weather(4), size: undefined, look: 'midnight', accent: 'sky', corners: 'round' },
    { ...light(2), look: 'daylight', accent: 'amber', corners: 'round' },
    { ...timer, look: 'contrast', accent: 'default', corners: 'sharp' },
    { ...fan, look: 'midnight', accent: 'coral', corners: 'medium' },
  ],
} satisfies Record<string, Placed[]>;

/** The widgets on the launcher's page in front. */
const placed = (ctx: CaptureContext): UiNode[] => ctx.nodes().filter((n) => /:id\/mhw_root$/.test(n.id) && n.x2 > n.x1);

/** Drags the launcher's resize handles of the widget just placed (the one that wasn't there `before`). */
async function resize(ctx: CaptureContext, before: UiNode[], { from, to }: NonNullable<Placed['size']>): Promise<void> {
  if (from[0] === to[0] && from[1] === to[1]) return;
  const at = (n: UiNode): string => `${n.x1},${n.y1}`;
  const old = new Set(before.map(at));
  const w = await waitUntil(ctx, 'the new widget on the home screen', () => placed(ctx).find((n) => !old.has(at(n))), 20_000);
  const dx = Math.round(((w.x2 - w.x1) / from[0]) * (to[0] - from[0]));
  const dy = Math.round(((w.y2 - w.y1) / from[1]) * (to[1] - from[1]));
  for (let attempt = 0; attempt < 3; attempt++) {
    // A long press without moving leaves the launcher's resize frame on the widget.
    ctx.swipe(w.x, w.y, w.x, w.y, 1100);
    await ctx.sleep(1800);
    if (dx) ctx.swipe(w.x2, w.y, Math.min(ctx.W - 8, Math.round(w.x2 + dx * 1.1)), w.y, 1500);
    await ctx.sleep(900);
    if (dy) ctx.swipe(Math.round(w.x + dx / 2), w.y2, Math.round(w.x + dx / 2), Math.round(w.y2 + dy * 1.1), 1500);
    await ctx.sleep(900);
    ctx.shell('input', 'keyevent', 'KEYCODE_BACK');
    await ctx.sleep(1200);
    const now = placed(ctx).find((n) => at(n) === at(w));
    if (now && now.x2 >= w.x2 + dx * 0.6 && now.y2 >= w.y2 + dy * 0.6) return;
  }
  throw new Error('the launcher did not resize the widget');
}

async function pin(ctx: CaptureContext, w: Placed): Promise<void> {
  const before = placed(ctx);
  ctx.shell('am', 'start', '-n', `${PKG}/.MainActivity`);
  await ctx.sleep(1800);
  const theme = widgetTheme(w.look ?? 'system', (w.accent ?? 'default') as 'default', w.corners ?? 'system', 1);
  const config = { type: w.type, entities: w.entities ?? [], ...(w.name ? { name: w.name } : {}), options: w.options ?? {} };
  const call = evaluate(ctx, `Capacitor.Plugins.HomeWidgets.pin(${JSON.stringify({ config, theme })})`, 20_000).catch(() => undefined);
  const add = await waitUntil(ctx, 'the launcher\'s "Add to home screen"', () => ctx.find(/^Add to home screen$/), 20_000);
  tapAt(ctx, add);
  await call;
  await ctx.sleep(2200);
  ctx.shell('input', 'keyevent', 'KEYCODE_HOME');
  await ctx.sleep(1500);
  if (w.size) await resize(ctx, before, w.size);
}

/** The covered parts: the launcher's search bar and suggested apps. */
function launcherChrome(ctx: CaptureContext): UiNode[] {
  // The whole hotseat band above the navigation bar's gesture pill.
  const hotseat = ctx.nodes().find((n) => /:id\/hotseat$/.test(n.id) && n.x2 > n.x1);
  if (!hotseat) throw new Error('The launcher shows no hotseat to cover');
  return [{ ...hotseat, y2: hotseat.y2 - 20 }];
}

/** The dock's plain stand-in: the search bar's outline and a row of circles where the apps were. */
function dockShapes(ctx: CaptureContext): Box[] {
  const nodes = ctx.nodes();
  const hotseat = nodes.find((n) => /:id\/hotseat$/.test(n.id) && n.x2 > n.x1);
  const search = nodes.find((n) => /:id\/search_container_hotseat$/.test(n.id) && n.x2 > n.x1);
  if (!hotseat || !search) return [];
  const size = search.y2 - search.y1;
  const y = (hotseat.y1 + search.y1) / 2;
  const count = 5;
  const step = (search.x2 - search.x1 - size) / (count - 1);
  const circles = Array.from({ length: count }, (_, i) => ({ x1: search.x1 + i * step, y1: y - size / 2, x2: search.x1 + i * step + size, y2: y + size / 2 }));
  return search.y1 - hotseat.y1 > size * 1.1 ? [search, ...circles] : [search];
}

async function homeWith(ctx: CaptureContext, id: string, layouts: { phone: Placed[]; tablet: Placed[] }): Promise<void> {
  if (!ctx.wants(id)) return;
  setUp(ctx);
  const phone = ctx.target === 'phone';
  const list = phone ? layouts.phone : layouts.tablet;
  // At the short phone display's own density the launcher's cells are too narrow for two lines of text.
  const before = density(ctx);
  if (phone) ctx.shell('wm', 'density', '360');
  ctx.shell('pm', 'clear', LAUNCHER);
  ctx.shell('cmd', 'wallpaper', 'set-dim-amount', '0');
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
  await save(ctx, id, launcherChrome(ctx), dockShapes(ctx));
  if (before) ctx.shell('wm', 'density', before);
}

export const home = (ctx: CaptureContext): Promise<void> => homeWith(ctx, '01-home', HOME);
export const colours = (ctx: CaptureContext): Promise<void> => homeWith(ctx, '02-colours', COLOURS);
