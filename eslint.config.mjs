import tsparser from "@typescript-eslint/parser";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";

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
		files: ["test/**/*.ts"],
		languageOptions: { globals: globals.node },
		rules: { "obsidianmd/no-nodejs-modules": "off" },
	},
	{
		// This test evaluates a validated CSS expression using Function.
		files: ["test/styles.test.ts"],
		rules: { "obsidianmd/rule-custom-message": "off" },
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
		ignores: ["main.js", "node_modules/**", "*.mjs"],
	},
];
