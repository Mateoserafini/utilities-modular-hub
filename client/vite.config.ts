import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // El manifest es un archivo propio en public/; el plugin solo genera el service worker.
      manifest: false,
      registerType: 'prompt',
      // El registro lo hace la app (useServiceWorkerUpdate).
      injectRegister: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: '/index.html',
        // La API nunca se cachea: los datos siempre vienen del servidor.
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [],
        // Manejadores de Web Push (push y notificationclick): archivo propio de public/ cargado por el sw.js generado.
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  // Un solo .env en la raíz del repo; Vite solo expone las variables VITE_*.
  envDir: '..',
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
