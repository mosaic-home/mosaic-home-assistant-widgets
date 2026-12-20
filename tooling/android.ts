/**
 * Build the web app, sync it into the Android project, build an APK and (optionally) install it.
 *
 *   node tooling/android.ts                 debug build, install on the only attached device
 *   node tooling/android.ts --serial <id>   install on that device
 *   node tooling/android.ts --release       release build (needs signing config, see README.md)
 *   node tooling/android.ts --build-only    do not install
 *
 * Gradle needs JDK 21+; Android Studio's bundled JBR is used when JAVA_HOME points at an older JDK.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const app = root;
const android = join(app, 'android');
const args = process.argv.slice(2);
const release = args.includes('--release');
const buildOnly = args.includes('--build-only');
const serialIndex = args.indexOf('--serial');
const serial = serialIndex >= 0 ? args[serialIndex + 1] : undefined;
const windows = process.platform === 'win32';

function run(command: string, commandArgs: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): void {
  const quoted = windows && command.includes(" ") ? `"${command}"` : command;
  const result = spawnSync(quoted, commandArgs, { cwd, env, stdio: 'inherit', shell: windows });
  if (result.status !== 0) throw new Error(`${command} ${commandArgs.join(' ')} failed (${result.status})`);
}

function javaHome(): string | undefined {
  const studio = windows
    ? 'C:\\Program Files\\Android\\Android Studio\\jbr'
    : process.platform === 'darwin'
      ? '/Applications/Android Studio.app/Contents/jbr/Contents/Home'
      : '/opt/android-studio/jbr';
  const current = process.env.JAVA_HOME;
  if (current && !/jdk-?1[0-7]/i.test(current)) return current;
  return existsSync(studio) ? studio : current;
}

const started = Date.now();
run('npx', ['tsc', '--noEmit'], app);
run('npx', ['vite', 'build'], app);
run('npx', ['cap', 'sync', 'android'], app);
const env = { ...process.env, JAVA_HOME: javaHome() };
run(windows ? join(android, 'gradlew.bat') : './gradlew', [release ? 'assembleRelease' : 'assembleDebug', '--console=plain', '-q'], android, env);

const releaseDir = join(android, 'app', 'build', 'outputs', 'apk', 'release');
// Without a signing key the release APK is unsigned (and cannot be installed).
const apk = release
  ? existsSync(join(releaseDir, 'app-release.apk'))
    ? join(releaseDir, 'app-release.apk')
    : join(releaseDir, 'app-release-unsigned.apk')
  : join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
console.log(`Built ${apk} in ${Math.round((Date.now() - started) / 1000)} s`);

if (!buildOnly) {
  const target = serial ? ['-s', serial] : [];
  execFileSync('adb', [...target, 'install', '-r', apk], { stdio: 'inherit' });
  // Android finishes setting the app up just after install; launching at once is sometimes dropped.
  execFileSync(process.execPath, ['-e', 'setTimeout(() => {}, 1500)']);
  execFileSync('adb', [...target, 'shell', 'am', 'start', '-n', 'dev.mosaichome.widgets/.MainActivity'], { stdio: 'inherit' });
}
