import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import kitchen from "./eslint-rules/plugin.mjs";

export default tseslint.config(
  { ignores: [".next/**", "node_modules/**", ".verify/**", ".data/**", ".claude/worktrees/**", "next-env.d.ts"] },
  {
    linterOptions: { reportUnusedDisableDirectives: "error" },
  },
  {
    files: ["**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: { globals: { process: "readonly", console: "readonly", URL: "readonly", fetch: "readonly", setTimeout: "readonly", clearTimeout: "readonly", AbortSignal: "readonly", Buffer: "readonly" } },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [...tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { "react-hooks": reactHooks, kitchen },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "kitchen/feature-boundaries": "error",
      "kitchen/client-server-boundary": "error",
      "kitchen/server-files-marked": "error",
      "kitchen/data-access-in-server": "error",
      "kitchen/no-use-effect": "error",
      "kitchen/no-imperative-timers": "error",
      "kitchen/no-comments": "error",
      "kitchen/member-portal-no-staff-ui": "error",
      "kitchen/no-bound-server-action": "error",
    },
  },
  {
    files: ["*.config.ts", "vitest.server-only-stub.ts"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
