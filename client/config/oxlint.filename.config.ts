import { defineConfig } from "oxlint";

export default defineConfig({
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
      },
    ],
  },
});
