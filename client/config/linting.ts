// oxlint-disable no-magic-numbers

import type { OxlintConfig } from "vite-plus/lint";

import { defineConfig } from "vite-plus";

import { ignorePatterns } from "./ignore-patterns";

const nativeRules = {
  "capitalized-comments": "off",
  "class-methods-use-this": "error",
  complexity: "off",
  "default-param-last": "error",
  "func-style": "warn",
  "id-length": ["error", { exceptions: ["_"] }],
  // Enforce camelCase/PascalCase identifiers and UPPER_SNAKE_CASE constants.
  "id-match": [
    "error",
    // TanStack Table v9 exports these API identifiers with underscores.
    // The id-match rule cannot scope exceptions to an import source, so whitelist
    // only the exported names used from @tanstack/react-table.
    "^(?:_|filterFn_includesString|sortFn_alphanumeric|sortFn_text|_*[a-z][a-zA-Z0-9]*_*|_*[A-Z][a-zA-Z0-9]*_*|_*[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_*)$",
    {
      classFields: true,
      properties: true,
    },
  ],
  "max-lines": "off",
  "max-lines-per-function": "off",
  "max-statements": ["warn", 30],
  "no-continue": "error",
  "no-magic-numbers": [
    "error",
    {
      enforceConst: true,
      ignoreArrayIndexes: true,
      ignoreClassFieldInitialValues: true,
      ignoreDefaultValues: true,
      ignoreEnums: true,
      ignoreNumericLiteralTypes: true,
      ignoreReadonlyClassProperties: true,
      ignoreTypeIndexes: true,
    },
  ],
  "no-nested-ternary": "error",
  "no-shadow": "off",
  "no-ternary": "off",
  "no-undefined": "error",
  "no-use-before-define": "error",
  "no-useless-call": "error",
  "no-void": "error",
  "no-warning-comments": "warn",
  "one-var": "off",
  "sort-imports": [
    "error",
    {
      ignoreCase: false,
      ignoreDeclarationSort: true,
      ignoreMemberSort: false,
    },
  ],
  "sort-keys": [
    "error",
    "asc",
    {
      natural: true,
    },
  ],
  "sort-vars": "error",
} satisfies NonNullable<OxlintConfig["rules"]>;

const typescriptRules = {
  "typescript/consistent-type-exports": "error",
  "typescript/consistent-type-imports": "error",
  "typescript/explicit-function-return-type": "off",
  "typescript/explicit-member-accessibility": "error",
  "typescript/explicit-module-boundary-types": "off",
  "typescript/no-floating-promises": "error",
  "typescript/no-misused-promises": "error",
  "typescript/no-non-null-assertion": "error",
  "typescript/no-unnecessary-condition": "error",
  "typescript/no-unnecessary-type-parameters": "off",
  "typescript/no-unsafe-class-instance-assignment": "off",
  "typescript/no-unsafe-type-assertion": "error",
  "typescript/no-useless-empty-export": "error",
  "typescript/only-throw-error": [
    "error",
    {
      allow: [
        {
          from: "package",
          name: ["NotFoundError", "Redirect"],
          package: "@tanstack/router-core",
        },
      ],
    },
  ],
  "typescript/prefer-enum-initializers": "error",
  "typescript/prefer-literal-enum-member": "error",
  "typescript/prefer-nullish-coalescing": [
    "error",
    {
      ignoreTernaryTests: true,
    },
  ],
  "typescript/prefer-readonly": "off",
  "typescript/prefer-readonly-parameter-types": "off",
  "typescript/return-await": ["error", "always"],
  "typescript/strict-boolean-expressions": "error",
  "typescript/switch-exhaustiveness-check": "error",
} satisfies NonNullable<OxlintConfig["rules"]>;

const reactRules = {
  "react/button-has-type": "error",
  "react/checked-requires-onchange-or-readonly": "error",
  "react/exhaustive-deps": "error",
  "react/forbid-component-props": "off",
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
  "react/jsx-curly-brace-presence": "warn",
  "react/jsx-filename-extension": "off",
  "react/jsx-handler-names": "error",
  "react/jsx-key": "error",
  "react/jsx-max-depth": "off",
  "react/jsx-no-constructed-context-values": "error",
  "react/jsx-no-duplicate-props": "error",
  "react/jsx-no-literals": "off",
  "react/jsx-no-target-blank": "error",
  "react/jsx-pascal-case": "error",
  "react/jsx-props-no-spread-multi": "error",
  "react/jsx-props-no-spreading": "off",
  "react/no-array-index-key": "error",
  // Route modules intentionally colocate small, private components used by one screen.
  "react/no-multi-comp": "off",
  "react/no-namespace": "error",
  "react/no-object-type-as-default-prop": "error",
  "react/no-set-state": "off",
  "react/no-string-refs": "error",
  "react/only-export-components": "off",
  "react/react-in-jsx-scope": "off",
  "react/rules-of-hooks": "error",
} satisfies NonNullable<OxlintConfig["rules"]>;

const importRules = {
  "import/consistent-type-specifier-style": ["error", "prefer-top-level-if-only-type-imports"],
  "import/exports-last": "error",
  "import/max-dependencies": "off",
  "import/no-named-export": "off",
  "import/no-nodejs-modules": [
    "error",
    {
      allow: ["node:path", "node:process"],
    },
  ],
  "import/no-unassigned-import": ["error", { allow: ["**/*.css"] }],
  "import/prefer-default-export": "off",
} satisfies NonNullable<OxlintConfig["rules"]>;

const eprRules = {
  "epr/jsx-sort-props": [
    "error",
    {
      ignoreCase: false,
      noSortAlphabetically: false,
    },
  ],
} satisfies NonNullable<OxlintConfig["rules"]>;

const perfectionistRules = {
  "perfectionist/sort-interfaces": [
    "error",
    {
      order: "asc",
      type: "natural",
    },
  ],
  "perfectionist/sort-objects": [
    "error",
    {
      order: "asc",
      type: "natural",
      useConfigurationIf: {
        objectType: "destructured",
      },
    },
    {
      type: "unsorted",
    },
  ],
} satisfies NonNullable<OxlintConfig["rules"]>;

const viteConfig = defineConfig({
  lint: {
    categories: {
      correctness: "error",
      nursery: "off",
      pedantic: "error",
      perf: "off",
      restriction: "error",
      style: "error",
      suspicious: "error",
    },

    env: {
      browser: true,
      serviceworker: true,
    },

    ignorePatterns,

    jsPlugins: [
      {
        name: "epr",
        specifier: "eslint-plugin-react",
      },
      {
        name: "perfectionist",
        specifier: "eslint-plugin-perfectionist",
      },
    ],

    options: {
      reportUnusedDisableDirectives: "error",
      typeAware: true,
      typeCheck: true,
    },

    plugins: ["eslint", "import", "typescript", "react"],

    rules: {
      ...nativeRules,
      ...typescriptRules,
      ...reactRules,
      ...importRules,
      ...eprRules,
      ...perfectionistRules,
    },

    settings: {
      react: {
        version: "19.3.1",
      },
    },
  },
});

// oxlint-disable-next-line import/no-default-export
export { viteConfig as default };
