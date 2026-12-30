/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app under /<repo>/; set BASE_PATH there. Local and other hosts use /.
const base = process.env.BASE_PATH ?? '/';

/**
 * Content-Security-Policy for the built app (GitHub Pages cannot send headers, so it is a meta tag).
 * Only in builds: the dev server injects an inline React refresh script that 'self' would block.
 * Connectors add their declared hosts (`permissions`) to connect-src when they arrive; e2e checks them.
 * The person's own Home Assistant (#318) cannot be on that list: only the unseen `relay.html` may reach it.
 * Open-Meteo (#118): town search and forecast. intervals.icu (#128): token exchange, activities, revoke.
 * Google Calendar (#317): planned sessions (www.googleapis.com), revoke (oauth2.googleapis.com).
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://geocoding-api.open-meteo.com https://api.open-meteo.com https://intervals.icu https://www.googleapis.com https://oauth2.googleapis.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** `relay.html` (app/haRelay.ts) holds no data and shows nothing; it may only run its script and send. */
export const RELAY_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  'connect-src https: http:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const cspMeta = (): Plugin => ({
  name: 'weekbeat-csp',
  apply: 'build',
  transformIndexHtml: (_html, { path }) => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: path === '/relay.html' ? RELAY_CSP : CSP },
      injectTo: 'head-prepend',
    },
  ],
});

export default defineConfig({
  base,
  build: { rollupOptions: { input: ['index.html', 'relay.html'] } },
  plugins: [
    cspMeta(),
    react(),
    VitePWA({
      // The Android app ships its files itself; a service worker would keep old ones after an update.
      disable: process.env.VITE_NATIVE === '1',
      registerType: 'prompt',
      includeAssets: ['logo-pads.svg'],
      // The self-hosted fonts (app/fonts.css) work offline too.
      workbox: { globPatterns: ['**/*.{js,css,html,woff2}'] },
      manifest: {
        name: 'Weekbeat – Wochenplaner für Bewegung',
        short_name: 'Weekbeat',
        description: 'Deine Woche für Bewegung und Wohlbefinden – realistisch geplant.',
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#2347d9',
        background_color: '#2347d9',
        // Installed apps only take a new picture when its address is new: give changed icons a new name.
        icons: [
          { src: 'logo-pads-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'logo-pads-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'logo-pads-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'logo-pads.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
    }),
  ],
  test: {
    include: ['{core,connectors,knowledge,exercises,app}/**/*.test.ts'],
    environment: 'node',
    // Read by looks.test.ts; other styles stay empty in tests.
    css: { include: /looks\.css/ },
    coverage: {
      provider: 'v8',
      include: ['core/**/*.ts', 'connectors/**/*.ts', 'knowledge/**/*.ts', 'exercises/**/*.ts'],
      exclude: ['**/*.test.ts', '**/types.ts', '**/index.ts'],
      reporter: ['text-summary', 'html', 'lcov'],
      // The planner and game must stay well tested; raise these as v0.1 grows.
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
});
