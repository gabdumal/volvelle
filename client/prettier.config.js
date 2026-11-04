/**
 * @see https://prettier.io/docs/configuration
 * @type {import('prettier').Config & import('prettier-plugin-tailwindcss').PluginOptions}
 */
const config = {
  endOfLine: "lf",
  plugins: ["prettier-plugin-tailwindcss"],
  printWidth: 80,
  semi: true,
  singleQuote: false,
  tabWidth: 2,
  tailwindFunctions: ["clsx", "cx", "cn", "cva", "tw"],
  tailwindStylesheet: "src/app/index.css",
  trailingComma: "all",
};

export default config;
