import { defineConfig } from "oxlint";

const viteConfig = defineConfig({
  categories: {
    correctness: "off",
    nursery: "off",
    pedantic: "off",
    perf: "off",
    restriction: "off",
    style: "off",
    suspicious: "off",
  },

  plugins: ["unicorn"],

  rules: {
    "unicorn/filename-case": [
      "error",
      {
        case: "kebabCase",
        ignore: ["routeTree.gen.ts"],
      },
    ],
  },
});

// oxlint-disable-next-line import/no-default-export
export { viteConfig as default };
