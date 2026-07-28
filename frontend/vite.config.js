import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.svg', 'icons/icon-512.svg'],
      manifest: {
        name: 'Cultura Constitución',
        short_name: 'Cultura',
        description: 'Plataforma de gestión cultural de la Municipalidad de Constitución',
        theme_color: '#185FA5',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        lang: 'es-CL',
        categories: ['lifestyle', 'entertainment', 'events'],
        icons: [
          { src: '/icons/icon-192.svg', sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' },
          { src: '/icons/icon-512.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/res\.cloudinary\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cloudinary-images',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Solo se cachea la cartelera ANÓNIMA.
            //
            // La respuesta de /api/eventos ahora depende de si hay sesión: el
            // anónimo recibe solo el mes en curso, el vecino registrado la
            // cartelera completa. Sin el chequeo del header Authorization, un
            // vecino que acaba de registrarse recibiría durante 5 minutos la
            // respuesta anónima recortada desde caché y vería su cartelera
            // bloqueada aun teniendo sesión — reportado como "el registro no
            // funciona".
            //
            // Las respuestas autenticadas van siempre a la red y no se guardan.
            // /api/beneficios y /api/mis-inscripciones no se cachean en absoluto:
            // son datos privados.
            urlPattern: ({ url, request }) => url.pathname.startsWith('/api/eventos')
              && !request.headers.has('authorization'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-eventos-publico',
              networkTimeoutSeconds: 8,
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 5 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})
