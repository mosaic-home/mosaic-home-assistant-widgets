import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    // The widget gallery draws any Material Design Icon an entity names, so the icon set is in the bundle.
    chunkSizeWarningLimit: 4000,
  },
  server: { host: true, port: 5174 },
});
