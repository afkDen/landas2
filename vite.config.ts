import { openingScript } from './src/app/opening-plugin';
import { importedAtStart, splitMessages } from './src/i18n/split-messages';
import { trustPages } from './src/trust/prerender';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { serveData } from './server/dev/data-files';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The face detector's wasm runtime (report photos) is served from this site, never a CDN, and only fetched when a
// walker adds a photo. Copied from the pinned @mediapipe/tasks-vision package; not precached for offline use.
const MEDIAPIPE = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
const mediapipeFile = (name: string) => readFileSync(`node_modules/@mediapipe/tasks-vision/wasm/${name}`);

const port = Number(process.env.PORT ?? 3100);

/**
 * The map home is made of some forty small modules that other screens share in part. Left alone each becomes its own
 * file, and a phone on a slow line waits for them a handful at a time. Two files instead: what many screens use, and
 * what is the map home's own.
 */
const home = importedAtStart(['src/map/HomePage.tsx', 'src/map/HomePanel.tsx']);
const start = importedAtStart(['src/app/main.tsx']);
const inHome = (id: string) => {
  const file = resolve(id.split('?')[0]!);
  return home.has(file) && !start.has(file);
};

export default defineConfig({
  plugins: [
    // Dev only: /data/… serves the local pipeline output (data/build) with Range support. Never in the build.
    {
      name: 'landas-local-data',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          // Let Vite transform the bundled station catalogue into a JSON module.
          if (
            req.url?.split('?')[0] === '/data/stations/stations.json' &&
            new URLSearchParams(req.url.split('?')[1]).has('import')
          )
            return next();
          if (!serveData(req, res)) next();
        });
      },
    },
    {
      name: 'landas-mediapipe',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const name = req.url?.split('?')[0]?.replace('/vendor/mediapipe/', '');
          if (!req.url?.startsWith('/vendor/mediapipe/') || !name || !MEDIAPIPE.includes(name)) return next();
          res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
          res.end(mediapipeFile(name));
        });
      },
      generateBundle() {
        for (const name of MEDIAPIPE) {
          this.emitFile({ type: 'asset', fileName: `vendor/mediapipe/${name}`, source: mediapipeFile(name) });
        }
      },
    },
    react(),
    openingScript(),
    splitMessages(),
    trustPages(),
    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './src/i18n/paraglide',
      // The static trust renderer reads the same compiled modules outside Vite.
      outputStructure: 'locale-modules',
      emitTsDeclarations: true,
      strategy: ['localStorage', 'globalVariable', 'baseLocale'],
    }),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      includeManifestIcons: false,
      manifest: {
        name: 'LANDAS',
        short_name: 'LANDAS',
        description: 'Accessible walking navigation for the Philippines, open source and free.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#F0F0EB',
        theme_color: '#F0F0EB',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
        ],
      },
      // Map glyph ranges (.pbf) and sprite sheets (JSON + PNG) are precached so labels and icons draw offline even
      // when the first visit went straight to /offline and the map never ran with signal.
      injectManifest: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2,mp3,pbf}', 'sprites/*.json'],
        // The face detector (worker, wasm runtime, model) loads only when a walker adds a photo, with signal.
        globIgnores: ['icons/icon-*.png', 'vendor/**', 'models/**', 'assets/face-worker-*.js'],
      },
      devOptions: { enabled: false },
    }),
  ],
  // Loopback IPv4 only: reachable as localhost and 127.0.0.1, never exposed to the network.
  server: { port, strictPort: true, host: '127.0.0.1' },
  preview: { port, strictPort: true, host: '127.0.0.1' },
  build: {
    sourcemap: true,
    target: 'es2023',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'shared', test: inHome, minShareCount: 5, priority: 2 },
            { name: 'home', test: inHome, priority: 1 },
          ],
        },
      },
    },
  },
});
