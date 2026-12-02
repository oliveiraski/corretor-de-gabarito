import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // sw so no build. manifest e icones ja estao em public/, por isso manifest: false
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,woff,png,svg,ico,webmanifest,json}'],
        navigateFallback: '/index.html',
        globIgnores: ['slide/**', 'quiz/**'],
        navigateFallbackDenylist: [/^\/api\//, /^\/slide/, /^\/quiz/],
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // o worker do detector e os pedacos grandes tambem entram
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  build: {
    rolldownOptions: {
      output: {
        // bibliotecas em pedacos separados, mudam pouco e ficam no cache
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            { name: 'componentes', test: /node_modules[\\/](radix-ui|@radix-ui|lucide-react|sonner|@tanstack|clsx|tailwind-merge|class-variance-authority)[\\/]/ },
            // recharts so entra nas telas com grafico
            { name: 'graficos', test: /node_modules[\\/](recharts|d3-[a-z-]+|victory-vendor|@reduxjs|redux|immer|reselect|decimal\.js-light|internmap|react-redux)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:18420' },
  },
})
