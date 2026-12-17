/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app from /<repo>/; the Pages workflow sets BASE_PATH.
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-maskable.svg'],
      manifest: {
        name: 'GateVoice',
        short_name: 'GateVoice',
        description: 'Speak to every passenger in their own language.',
        theme_color: '#0a5c6b',
        background_color: '#0a5c6b',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // App shell, fonts and seed data are precached so everything except
        // translation / cloud speech works with no signal.
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,json}'],
        navigateFallback: `${base}index.html`,
        navigateFallbackDenylist: [/\/api\//],
      },
    }),
  ],
  server: {
    // `npm run dev:api` runs the Worker on 8787; Vite forwards /api to it.
    proxy: { '/api': 'http://localhost:8787' },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
