import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.mosaichome.widgets',
  appName: 'Mosaic Widgets',
  webDir: 'dist',
  // Plugin calls carry tokens (secure storage): never write them to the system log, not even in debug builds.
  loggingBehavior: 'none',
  android: {
    // Home Assistant on the home network is usually plain http while the app origin is https://localhost.
    allowMixedContent: true,
    backgroundColor: '#0c111a',
  },
};

export default config;
