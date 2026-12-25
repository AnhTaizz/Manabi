import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

/*
 * GitHub Pages serves the app from /<repo>/, Vercel and any other static host
 * from the root. BASE_PATH switches between them; everything downstream (the
 * router basename, the manifest, the service worker scope) derives from it, so
 * there is one place to change.
 */
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Manabi',
        short_name: 'Manabi',
        description: 'Học từ vựng và ôn thi bằng thẻ ghi nhớ, dữ liệu lưu trên thiết bị.',
        lang: 'vi',
        theme_color: '#4255ff',
        background_color: '#f6f7fb',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'] },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Typing through a whole game takes up to 4 s here and more on a busy computer.
    // Tests say what must happen, not how fast, so only a stuck one should run out.
    testTimeout: 30_000,
  },
})
