import eslint from "@eslint/js";
import perfectionistPlugin from "eslint-plugin-perfectionist";
import reactPlugin from "eslint-plugin-react";
import reactHooksPlugin from "eslint-plugin-react-hooks";
import reactRefreshPlugin from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * A shared ESLint configuration for the repository.
 *
 * @type {import("eslint").Linter.Config[]}
 * */
const config = defineConfig(
  globalIgnores([
    ".vscode",
    "build",
    "dist",
    "node_modules",
    "public",
    "src-tauri",
    "src/features/**/domain/names-of-*.ts",
    "src/features/**/domain/rules-of-*.ts",
    "src/shared/api/tauri.ts",
    "target",
  ]),

  /* ESLint rules */
  eslint.configs.all,
  {
    rules: {
      camelcase: ["error", { properties: "never" }],
      "capitalized-comments": ["off", { ignoreConsecutiveComments: true }],
      // Disable, in order to use @typescript-eslint/class-methods-use-this
      "class-methods-use-this": "off",
      // Disable, in order to use @typescript-eslint/default-param-last
      "default-param-last": "off",
      "func-style": "warn",
      "id-length": ["error", { exceptions: ["_"] }],
      "max-lines": "off",
      "max-lines-per-function": ["off", 70],
      "max-statements": ["error", 30],
      "no-alert": "off",
      "no-console": ["warn", { allow: ["error"] }],
      "no-continue": "off",
      "no-empty-pattern": ["error", { allowObjectPatternsAsParameters: true }],
      // Disable, in order to use @typescript-eslint/no-magic-numbers
      "no-magic-numbers": "off",
      // Disable, in order to use @typescript-eslint/no-shadow
      "no-shadow": "off",
      "no-ternary": "off",
      // Disable, in order to use @typescript-eslint/no-use-before-define
      "no-use-before-define": "off",
      "no-warning-comments": "warn",
      "one-var": "off",
      "restrict-template-expressions": "off",
      // Disable, in order to use perfectionist/sort-imports
      "sort-imports": "off",
      // Disable, in order to use perfectionist/sort-object-types
      "sort-keys": "off",
      // Disable, in order to use perfectionist/sort-variable-declarations
      "sort-vars": "off",
    },
  },

  /* TypeScript ESLint rules */
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.js", "prettier.config.js"],
        },
      },
    },
  },
  {
    rules: {
      "@typescript-eslint/class-methods-use-this": "error",
      // Disabled, because it is recommended to use noImplicitReturns in tsconfig.json instead
      "@typescript-eslint/consistent-return": "off",
      "@typescript-eslint/consistent-type-exports": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/default-param-last": "error",
      "@typescript-eslint/explicit-function-return-type": "off",
      "@typescript-eslint/explicit-member-accessibility": "error",
      "@typescript-eslint/explicit-module-boundary-types": "off",
      "@typescript-eslint/no-magic-numbers": [
        "error",
        {
          ignoreEnums: true,
          ignoreNumericLiteralTypes: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
        },
      ],
      "@typescript-eslint/no-misused-promises": [
        2,
        {
          checksVoidReturn: {
            attributes: false,
          },
        },
      ],
      "@typescript-eslint/no-shadow": [
        "error",
        {
          builtinGlobals: false,
          hoist: "all",
          ignoreFunctionTypeParameterNameValueShadow: false,
          ignoreTypeValueShadow: true,
        },
      ],
      "@typescript-eslint/no-unnecessary-type-parameters": "off",
      "@typescript-eslint/no-unsafe-type-assertion": "error",
      "@typescript-eslint/no-use-before-define": "error",
      "@typescript-eslint/no-useless-empty-export": "error",
      "@typescript-eslint/prefer-enum-initializers": "error",
      "@typescript-eslint/prefer-literal-enum-member": "off",
      "@typescript-eslint/prefer-readonly": "error",
      "@typescript-eslint/prefer-readonly-parameter-types": "off",
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowNumber: true,
        },
      ],
      "@typescript-eslint/strict-boolean-expressions": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  {
    files: ["eslint.config.js"],
    rules: {
      "@typescript-eslint/no-magic-numbers": "off",
    },
  },

  /* Perfectionist plugin rules */
  {
    plugins: {
      perfectionist: perfectionistPlugin,
    },
    rules: {
      "perfectionist/sort-array-includes": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-classes": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-decorators": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-enums": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-exports": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-heritage-clauses": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-imports": [
        "error",
        {
          fallbackSort: { order: "asc", type: "natural" },
          groups: [
            "side-effect",
            "type-import",
            ["value-builtin", "value-external"],
            "type-internal",
            "value-internal",
            ["type-parent", "type-sibling", "type-index"],
            ["value-parent", "value-sibling", "value-index"],
            "ts-equals-import",
            "unknown",
          ],
          ignoreCase: false,
          newlinesBetween: 1,
          order: "asc",
          sortSideEffects: true,
          type: "natural",
        },
      ],
      "perfectionist/sort-interfaces": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-intersection-types": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-jsx-props": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-maps": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-modules": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-named-exports": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-named-imports": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-object-types": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-objects": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-sets": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-switch-case": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-union-types": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
      "perfectionist/sort-variable-declarations": [
        "error",
        {
          fallbackSort: { type: "alphabetical" },
          ignoreCase: false,
          order: "asc",
          type: "natural",
        },
      ],
    },
  },

  /* Globals */
  {
    languageOptions: {
      globals: globals.browser,
    },
  },

  /* React plugin rules */
  {
    files: ["**/*.{js,mjs,cjs,jsx,mjsx,ts,tsx,mtsx}"],
    ...reactPlugin.configs.flat.recommended,
    ...reactPlugin.configs.flat["jsx-runtime"],
    languageOptions: {
      ...reactPlugin.configs.flat.recommended.languageOptions,
      globals: {
        ...globals.serviceworker,
        ...globals.browser,
      },
    },
    rules: {
      "react/boolean-prop-naming": "error",
      "react/button-has-type": "off",
      "react/checked-requires-onchange-or-readonly": "error",
      "react/default-props-match-prop-types": "error",
      "react/destructuring-assignment": "error",
      "react/forward-ref-uses-ref": "error",
      "react/function-component-definition": [
        "error",
        {
          namedComponents: "arrow-function",
          unnamedComponents: "arrow-function",
        },
      ],
      "react/hook-use-state": "error",
      "react/iframe-missing-sandbox": "error",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-child-element-spacing": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-closing-bracket-location": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-closing-tag-location": "off",
      "react/jsx-curly-brace-presence": "warn",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-curly-newline": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-curly-spacing": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-equals-spacing": "off",
      // Disabled, since this do not account for typescript extensions.
      "react/jsx-filename-extension": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-first-prop-new-line": "off",
      "react/jsx-handler-names": "error",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-indent": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-indent-props": "off",
      "react/jsx-key": "error",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-max-props-per-line": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-newline": "off",
      "react/jsx-no-bind": "off",
      "react/jsx-no-constructed-context-values": "error",
      "react/jsx-no-duplicate-props": "error",
      "react/jsx-no-leaked-render": "error",
      "react/jsx-no-target-blank": "error",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-one-expression-per-line": "off",
      "react/jsx-pascal-case": "error",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-props-no-multi-spaces": "off",
      "react/jsx-props-no-spread-multi": "error",
      "react/jsx-props-no-spreading": "off",
      // Disabled in order to use perfectionist/sort-jsx-props instead.
      "react/jsx-sort-props": "off",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/jsx-tag-spacing": "off",
      "react/no-access-state-in-setstate": "error",
      // Disabled, since this is responsibility of the formatter (Prettier).
      "react/no-adjacent-inline-elements": "off",
      "react/no-array-index-key": "error",
      "react/no-multi-comp": [
        "warn",
        {
          ignoreStateless: true,
        },
      ],
      "react/no-namespace": "error",
      "react/no-object-type-as-default-prop": "error",
      "react/no-string-refs": "error",
      // Disabled in order to use perfectionist
      "react/sort-comp": "off",
      // Disabled in order to use perfectionist
      "react/sort-default-props": "off",
      // Disabled in order to use perfectionist
      "react/sort-prop-types": "off",
    },
  },

  /* React hooks plugin rules */
  reactHooksPlugin.configs.flat.recommended,
  {
    /* React Hooks plugin rules */
    rules: {
      // React scope no longer necessary with new JSX transform.
      "react/react-in-jsx-scope": "off",
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },

  /* React Refresh plugin rules */
  {
    extends: [reactRefreshPlugin.configs.vite],
    files: ["**/*.{js,mjs,cjs,jsx,mjsx,ts,tsx,mtsx}"],
    rules: {
      "react-refresh/only-export-components": [
        "off",
        {
          allowConstantExport: true,
          allowExportNames: [
            "middleware",
            "clientMiddleware",
            "loader",
            "clientLoader",
            "action",
            "clientAction",
            "ErrorBoundary",
            "HydrateFallback",
            "headers",
            "handle",
            "links",
            "meta",
            "shouldRevalidate",
          ],
        },
      ],
    },
  },
);

export { config as default };
