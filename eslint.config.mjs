import { defineConfig, globalIgnores } from "eslint/config";
import eslint from "@eslint/js";
import next from "@next/eslint-plugin-next";
import jsxA11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  globalIgnores([
    ".next/**",
    "dist/**",
    "dist-static/**",
    "dist-miniprogram/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat["jsx-runtime"],
  reactHooks.configs.flat["recommended-latest"],
  jsxA11y.flatConfigs.recommended,
  next.configs["core-web-vitals"],
  {
    files: ["miniprogram/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { App: "readonly", Page: "readonly", wx: "readonly", worker: "readonly" },
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-vars": ["error", { "caughtErrorsIgnorePattern": "^_" }],
      // This target is not a browser; its local `model` is not window.model.
      "no-redeclare": ["error", { "builtinGlobals": false }],
    },
  },
  {
    files: ["tests-miniprogram/**/*.mjs"],
    // Native CommonJS modules are deliberately instantiated in the VM harness.
    rules: { "@next/next/no-assign-module-variable": "off" },
  },
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
      },
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
]);

export default eslintConfig;
