import { defineConfig } from "vite-plus";

import { ignorePatterns } from "./ignore-patterns";

const viteConfig = defineConfig({
  fmt: {
    endOfLine: "lf",
    ignorePatterns,
    sortImports: {
      groups: [
        "side_effect_style",
        "side_effect",
        "type-import",
        ["value-builtin", "value-external"],
        "type-internal",
        "value-internal",
        ["type-parent", "type-sibling", "type-index"],
        ["value-parent", "value-sibling", "value-index"],
        "style",
        "unknown",
      ],
      ignoreCase: false,
      internalPattern: ["@/"],
      newlinesBetween: true,
      order: "asc",
      sortSideEffects: true,
    },
    sortTailwindcss: {
      functions: ["clsx", "cx", "cn", "cva", "tw"],
      stylesheet: "src/app/styles/index.css",
    },
  },
});

// oxlint-disable-next-line import/no-default-export
export { viteConfig as default };
