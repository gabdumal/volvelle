// oxlint-disable no-undefined, typescript/strict-boolean-expressions typescript/no-unsafe-type-assertion no-magic-numbers

import resolve from "node:path";
import process from "node:process";
import { type PluginOption, defineConfig, lazyPlugins } from "vite-plus";

import formattingConfig from "./config/formatting";
import lintingConfig from "./config/linting";

const host = process.env.TAURI_DEV_HOST,
  // React and Tailwind plugins use their own Vite type imports.
  // Normalize their plugin arrays at this boundary to Vite+'s bundled Vite PluginOption type.
  // Lazy imports also keep these plugins out of `vp fmt`, `vp lint`, and metadata config loads.
  loadPlugins = async (): Promise<PluginOption[]> => {
    const [{ default: react }, { default: tailwindcss }] = await Promise.all([
      import("@vitejs/plugin-react"),
      import("@tailwindcss/vite"),
    ]);

    return [
      ...(react() as unknown as PluginOption[]),
      ...(tailwindcss() as unknown as PluginOption[]),
    ];
  };

// https://vite.dev/config/
export default defineConfig({
  ...formattingConfig,
  ...lintingConfig,

  build: {
    minify: !process.env.TAURI_ENV_DEBUG,
    sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari13",
  },

  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_ENV_*"],

  plugins: lazyPlugins(loadPlugins),

  resolve: {
    alias: {
      "@": resolve.resolve(import.meta.dirname, "./src"),
    },
  },

  server: {
    hmr: host
      ? {
          host,
          port: 1421,
          protocol: "ws",
        }
      : undefined,
    host: host ?? false,
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
