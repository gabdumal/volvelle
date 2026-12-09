import resolve from "node:path";
import process from "node:process";
import { type PluginOption, defineConfig, lazyPlugins } from "vite-plus";

import formattingConfig from "./config/formatting";
import lintingConfig from "./config/linting";

const VITE_DEV_SERVER_PORT = 1420;
const TAURI_HMR_PORT = 1421;
const CHROMIUM_BUILD_TARGET = "chrome105";
const SAFARI_BUILD_TARGET = "safari13";
const COUNT_OF_DEVELOPMENT_MODULES_ALLOWED_IN_PRODUCTION = 0;
const FRAGMENTS_OF_MODULES_EXCLUDED_FROM_PRODUCTION = [
  "/src/app/composition/",
  "/src/shared/development/",
  "/src/shared/query/development/",
  "/src/shared/mutation/development/",
  "/src/shared/router/loading-of-entity-with-development-state.dev.",
  "/src/shared/router/state-of-development-route.dev.",
  "/@tanstack/devtools/",
  "/@tanstack/form-devtools/",
  "/@tanstack/query-devtools/",
  "/@tanstack/router-devtools-core/",
  "/@tanstack/react-devtools/",
  "/@tanstack/react-form-devtools/",
  "/@tanstack/react-query-devtools/",
  "/@tanstack/react-router-devtools/",
  "tauri-plugin-dev-invoke-api",
  "tanstack-devtools",
] as const;
const host = process.env.TAURI_DEV_HOST ?? null;

const assertDevelopmentModulesAreExcludedFromProduction = (): PluginOption => {
  let isProductionBuild = false;

  return {
    apply: "build",
    configResolved: (config) => {
      isProductionBuild = config.isProduction;
    },
    generateBundle(_options, bundle) {
      if (!isProductionBuild) {
        return;
      }

      const idsOfBundledModules = Object.values(bundle).flatMap((output) =>
        output.type === "chunk" ? Object.keys(output.modules) : [],
      );
      const idsOfDevelopmentModules = idsOfBundledModules.filter((idOfModule) => {
        const normalizedId = idOfModule.replaceAll("\\", "/");
        return (
          FRAGMENTS_OF_MODULES_EXCLUDED_FROM_PRODUCTION.some((fragment) =>
            normalizedId.includes(fragment),
          ) ||
          (normalizedId.includes("/src/features/") && normalizedId.includes("/development/"))
        );
      });

      if (idsOfDevelopmentModules.length > COUNT_OF_DEVELOPMENT_MODULES_ALLOWED_IN_PRODUCTION) {
        this.error(
          `Production bundles must not contain development scenarios, fixtures, route states, or devtools.\n${idsOfDevelopmentModules.join(
            "\n",
          )}`,
        );
      }
    },
    name: "assert-development-modules-are-excluded-from-production",
  };
};

const loadPlugins = async (): Promise<PluginOption[]> => {
  const [{ devtools }, { tanstackRouter }, { default: react }, { default: tailwindcss }] =
    await Promise.all([
      import("@tanstack/devtools-vite"),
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

  return [
    assertDevelopmentModulesAreExcludedFromProduction(),
    devtools(),
    routerPluginOptions,
    reactPlugin,
    tailwindPlugin,
  ];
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

  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    pool: "vmThreads",
    setupFiles: ["./src/test/setup.ts"],
  },
});

// oxlint-disable-next-line import/no-default-export
export { viteConfig as default };
