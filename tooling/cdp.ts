/**
 * Evaluates a JavaScript expression in the debug app's WebView on a phone and prints the result.
 * The app must be in the foreground (a backgrounded WebView does not answer).
 *
 *   node tooling/cdp.ts --serial <serial> "Capacitor.Plugins.HomeWidgets.list()"
 *
 * Forwards tcp:9333 to the app's DevTools socket first (its pid changes on every install).
 */
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const serialAt = args.indexOf('--serial');
const serial = serialAt >= 0 ? args.splice(serialAt, 2)[1] : undefined;
const expression = args[0];
if (!expression) {
  console.error('Usage: node tooling/cdp.ts [--serial <serial>] "<expression>"');
  process.exit(2);
}

const adb = (...rest: string[]): string =>
  execFileSync('adb', [...(serial ? ['-s', serial] : []), ...rest], { encoding: 'utf8' }).trim();

const pid = adb('shell', 'pidof', 'dev.mosaichome.widgets');
if (!pid) {
  console.error('Mosaic is not running on the phone');
  process.exit(1);
}
adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);

const pages = (await (await fetch('http://127.0.0.1:9333/json')).json()) as { webSocketDebuggerUrl: string }[];
const socket = new WebSocket(pages[0]!.webSocketDebuggerUrl);
const timer = setTimeout(() => {
  console.error('No answer (is Mosaic in the foreground?)');
  process.exit(1);
}, 60_000);
socket.onopen = () =>
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
socket.onmessage = (event: MessageEvent) => {
  const message = JSON.parse(String(event.data)) as { id?: number; result?: { result?: { value?: unknown } }; error?: unknown };
  if (message.id !== 1) return;
  clearTimeout(timer);
  console.log(JSON.stringify(message.result?.result?.value ?? message.result ?? message.error, null, 2));
  process.exit(0);
};
