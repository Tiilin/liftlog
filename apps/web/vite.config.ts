import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // Unique per build. A new build forces a library check (sync-exercises.ts), so rows a
  // data migration changed reach clients right after the deploy, not up to a day later.
  define: { __APP_BUILD__: JSON.stringify(process.env.RENDER_GIT_COMMIT ?? new Date().toISOString()) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Crosscut",
        short_name: "Crosscut",
        description: "Workout tracker where every week leaves a ring",
        theme_color: "#15100c",
        background_color: "#15100c",
        display: "standalone",
        // Stable app identity for Android installs (WebAPK); equal to what Chrome derives from start_url.
        id: "/",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // App shell only (SPEC: bandwidth rules). Images are cached at runtime.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "/index.html",
        // Web Push: show notifications and open the app on tap (public/push-sw.js).
        importScripts: ["push-sw.js"],
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//],
        runtimeCaching: [
          {
            // Profile pictures: the URL includes the picture's hash, so a cached copy never goes stale.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/avatars/"),
            handler: "CacheFirst",
            options: {
              cacheName: "avatars",
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // The voice in guided yoga, a few MB: kept apart, so that many pictures can't push it out.
            urlPattern: ({ url }) => url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("/apps/web/voice/"),
            handler: "CacheFirst",
            options: { cacheName: "voice", expiration: { maxEntries: 2 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => url.hostname === "cdn.jsdelivr.net",
            handler: "CacheFirst",
            options: {
              cacheName: "exercise-images",
              expiration: { maxEntries: 2000, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: { "/api": "http://localhost:8787", "/.well-known": "http://localhost:8787" },
  },
  preview: {
    proxy: { "/api": "http://localhost:8787", "/.well-known": "http://localhost:8787" },
  },
});
