// oxlint-disable no-magic-numbers

import type { OxlintConfig } from "vite-plus/lint";

import { defineConfig } from "vite-plus";

import { ignorePatterns } from "./ignore-patterns";

const nativeRules = {
  "class-methods-use-this": "error",
  "default-param-last": "error",
  "func-style": "warn",
  "id-length": ["error", { exceptions: ["_"] }],
  // Enforce camelCase/PascalCase identifiers and UPPER_SNAKE_CASE constants.
  "id-match": [
    "error",
    "^(?:_|_*[a-z][a-zA-Z0-9]*_*|_*[A-Z][a-zA-Z0-9]*_*|_*[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_*)$",
    {
      classFields: true,
      properties: true,
    },
  ],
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
  "no-shadow": [
    "error",
    {
      hoist: "all",
      ignoreFunctionTypeParameterNameValueShadow: false,
      ignoreTypeValueShadow: false,
    },
  ],
  "no-ternary": "off",
  "no-use-before-define": "error",
  "no-useless-call": "error",
  "no-warning-comments": "warn",
  "one-var": "off",
  "sort-imports": "off",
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
  "typescript/explicit-member-accessibility": "error",
  "typescript/no-misused-promises": "error",
  "typescript/no-non-null-assertion": "error",
  "typescript/no-unnecessary-condition": "error",
  "typescript/no-unsafe-type-assertion": "error",
  "typescript/no-useless-empty-export": "error",
  "typescript/prefer-enum-initializers": "error",
  "typescript/prefer-literal-enum-member": "error",
  "typescript/prefer-readonly": "error",
  "typescript/prefer-readonly-parameter-types": "error",
  "typescript/strict-boolean-expressions": "error",
  "typescript/switch-exhaustiveness-check": "error",
} satisfies NonNullable<OxlintConfig["rules"]>;

const reactRules = {
  "react/button-has-type": "error",
  "react/checked-requires-onchange-or-readonly": "error",
  "react/exhaustive-deps": "error",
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
  "react/jsx-no-constructed-context-values": "error",
  "react/jsx-no-duplicate-props": "error",
  "react/jsx-no-target-blank": "error",
  "react/jsx-pascal-case": "error",
  "react/jsx-props-no-spread-multi": "error",
  "react/jsx-props-no-spreading": "off",
  "react/no-array-index-key": "error",
  "react/no-multi-comp": ["warn", { ignoreStateless: true }],
  "react/no-namespace": "error",
  "react/no-object-type-as-default-prop": "error",
  "react/no-string-refs": "error",
  "react/only-export-components": "off",
  "react/rules-of-hooks": "error",
} satisfies NonNullable<OxlintConfig["rules"]>;

export default defineConfig({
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

    options: {
      typeAware: true,
      typeCheck: true,
    },

    plugins: ["eslint", "typescript", "react"],

    rules: {
      ...nativeRules,
      ...typescriptRules,
      ...reactRules,
    },

    settings: {
      react: {
        version: "19.3.1",
      },
    },
  },
});
