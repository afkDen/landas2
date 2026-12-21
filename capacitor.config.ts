import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ph.landas.app',
  appName: 'LANDAS',
  // Only the page shown when the very first start has no signal. After one start with signal,
  // the site's own service worker opens it offline.
  webDir: 'android/shell',
  server: {
    // The app opens the live site, so it has the same address as its server. No other site may open inside the app,
    // because pages in it can use the phone's location service and voice: never add allowNavigation.
    url: 'https://landas2.vercel.app',
    errorPath: 'index.html',
  },
  android: {
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
