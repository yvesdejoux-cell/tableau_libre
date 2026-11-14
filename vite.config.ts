import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// @ts-expect-error type error without @types/node package
import process from "node:process";
import { version } from "./package.json";
import { webApp } from "./web/plugin.mjs";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // `npm run build:web` : la version web, à déposer telle quelle dans un dossier du site (dist-web)
  plugins: [react(), tailwindcss(), ...(mode === "web" ? [webApp()] : [])],
  ...(mode === "web" ? { base: "./", build: { outDir: "dist-web" } } : {}),

  // package.json est la seule source du numéro de version (tauri.conf.json le lit aussi)
  define: { __APP_VERSION__: JSON.stringify(version) },

  // ffmpeg.wasm lance son propre worker : le préempaquetage de Vite casserait son chemin
  optimizeDeps: { exclude: ["@ffmpeg/ffmpeg"] },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
