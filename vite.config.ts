import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/** The commit this is built from; with changes since, "+" and when it was built. */
function commit(): string {
  const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    const sha = git('rev-parse', '--short', 'HEAD');
    return git('status', '--porcelain') ? `${sha}+ · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC` : sha;
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  plugins: [react()],
  base: './',
  define: { __COMMIT__: JSON.stringify(commit()) },
  build: {
    target: 'es2022',
    sourcemap: false,
    // The widget gallery draws any Material Design Icon an entity names, so the icon set is in the bundle.
    chunkSizeWarningLimit: 4000,
  },
  server: { host: true, port: 5174 },
});
