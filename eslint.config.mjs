import tsparser from "@typescript-eslint/parser";
import obsidianmd from "eslint-plugin-obsidianmd";

export default [
	...obsidianmd.configs.recommended,
	{
		files: ["**/*.ts"],
		languageOptions: {
			parser: tsparser,
			parserOptions: { project: "./tsconfig.json" },
		},
	},
	{
		// The settings tab must still override display() so Obsidian <1.13 (no
		// declarative settings renderer) gets a rendered tab; 1.13 typings deprecate
		// display(), so the required override itself trips no-deprecated. The preset
		// forbids inline disables of that rule, hence this file-scoped exception.
		files: ["src/settings.ts"],
		rules: { "@typescript-eslint/no-deprecated": "off" },
	},
	{
		ignores: ["main.js", "node_modules/**", "*.mjs", "eslint.config.js"],
	},
];
