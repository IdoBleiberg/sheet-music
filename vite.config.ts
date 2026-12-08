/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// On GitHub Pages the site lives at /<repo-name>/; the deploy workflow sets BASE.
const base = process.env.BASE ?? "/";

export default defineConfig({
  base,
  test: { environment: "jsdom" },
  optimizeDeps: { include: ["pdfjs-dist", "opensheetmusicdisplay", "tone", "idb"] },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/*.png", "samples/*.mp3"],
      manifest: {
        name: "Sheet Music",
        short_name: "Sheets",
        description: "Read and play your sheet music",
        display: "standalone",
        orientation: "any",
        background_color: "#f5f1e8",
        theme_color: "#1f2937",
        start_url: base,
        scope: base,
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,mjs,css,html,png,svg,mp3,woff2}"],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
});
