import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  globalIgnores([
    "dist/**",
    "node_modules/**",
    "coverage/**",
    "obsidian-test-vault/**",
    "jest*.config.js",
    "esbuild.config.mjs",
    "version-bump.mjs"
  ]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.mjs"] }
      }
    }
  },
  {
    // The integration tests run outside Obsidian, where requestUrl does not exist.
    files: ["src/__tests__/integration/**"],
    rules: { "no-restricted-globals": "off" }
  },
  {
    files: ["**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { "argsIgnorePattern": "^_" }]
    }
  }
]);
