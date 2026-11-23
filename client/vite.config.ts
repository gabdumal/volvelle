import resolve from "node:path";
import process from "node:process";
import { type PluginOption, defineConfig, lazyPlugins } from "vite-plus";

import formattingConfig from "./config/formatting";
import lintingConfig from "./config/linting";

const VITE_DEV_SERVER_PORT = 1420;
const TAURI_HMR_PORT = 1421;
const CHROMIUM_BUILD_TARGET = "chrome105";
const SAFARI_BUILD_TARGET = "safari13";
const host = process.env.TAURI_DEV_HOST ?? null;

const loadPlugins = async (): Promise<PluginOption[]> => {
  const [{ tanstackRouter }, { default: react }, { default: tailwindcss }] = await Promise.all([
    import("@tanstack/router-plugin/vite"),
    import("@vitejs/plugin-react"),
    import("@tailwindcss/vite"),
  ]);

  const routerPluginOptions = tanstackRouter({
    autoCodeSplitting: true,
    generatedRouteTree: "./src/routeTree.gen.ts",
    quoteStyle: "double",
    routesDirectory: "./src/routes",
    semicolons: true,
    target: "react",
  });

  const reactPlugin = react();
  const tailwindPlugin = tailwindcss();

  return [routerPluginOptions, reactPlugin, tailwindPlugin];
};

let buildTarget = SAFARI_BUILD_TARGET;
if (process.env.TAURI_ENV_PLATFORM === "windows") {
  buildTarget = CHROMIUM_BUILD_TARGET;
}

const serverOptions: { hmr?: { host: string; port: number; protocol: "ws" } } = {};

if (host !== null) {
  serverOptions.hmr = {
    host,
    port: TAURI_HMR_PORT,
    protocol: "ws",
  };
}

const debugValue = process.env.TAURI_ENV_DEBUG;
const isDebugBuild = typeof debugValue === "undefined" ? false : debugValue !== "";

const viteConfig = defineConfig({
  ...formattingConfig,
  ...lintingConfig,

  build: {
    minify: !isDebugBuild,
    sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
    target: buildTarget,
  },

  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_ENV_*"],

  plugins: lazyPlugins(loadPlugins),

  resolve: {
    alias: {
      "@": resolve.resolve(import.meta.dirname, "./src"),
      "@app": resolve.resolve(import.meta.dirname, "./src/app"),
      "@entities": resolve.resolve(import.meta.dirname, "./src/entities"),
      "@features": resolve.resolve(import.meta.dirname, "./src/features"),
      "@routes": resolve.resolve(import.meta.dirname, "./src/routes"),
      "@shared": resolve.resolve(import.meta.dirname, "./src/shared"),
    },
  },

  server: {
    ...serverOptions,
    host: host ?? false,
    port: VITE_DEV_SERVER_PORT,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});

// oxlint-disable-next-line import/no-default-export
export { viteConfig as default };
