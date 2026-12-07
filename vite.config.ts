import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE is set by the deploy workflow (e.g. "/improhelper/" for GitHub Pages).
const base = process.env.BASE ?? '/';

export default defineConfig({
  base,
  // abcjs (notation, loaded only by the Licks page) is one ~500 kB chunk.
  build: { chunkSizeWarningLimit: 600 },
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      pwaAssets: { config: true },
      manifest: {
        name: 'ImproHelper',
        short_name: 'ImproHelper',
        description: 'Backing tracks, chords and scales for improvisation practice',
        theme_color: '#14161a',
        background_color: '#14161a',
        display: 'fullscreen',
        orientation: 'any',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,json,txt,mp3,ogg,wav}'],
      },
    }),
  ],
});
