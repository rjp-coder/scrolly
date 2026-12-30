import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Using a relative base ('./') means the build works when hosted
// at https://username.github.io/repo-name/ without any extra config.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Generates dist/sw.js, which precaches every built file.
    VitePWA({
      // Registered in src/registerSW.js: the plugin's own auto-update helper
      // reloads open pages, which would lose unsaved lyrics.
      injectRegister: false,
      // Lets phones and desktops install the app
      manifest: {
        name: 'Lyric Scroller',
        short_name: 'Lyrics',
        description: 'Paste song lyrics and auto-scroll through them at your own speed.',
        display: 'standalone',
        background_color: '#0E0F12',
        theme_color: '#0E0F12',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      includeManifestIcons: false, // already matched by globPatterns
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  base: './',
})
