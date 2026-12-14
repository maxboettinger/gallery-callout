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
		files: ["test/**/*.ts"],
		rules: { "obsidianmd/no-nodejs-modules": "off" },
	},
	{
		// Permit the inline exception for the theme padding measurement probe.
		files: ["src/enhance.ts"],
		rules: {
			"eslint-comments/no-restricted-disable": [
				"error", "obsidianmd/*", "!obsidianmd/no-misused-promises",
				"!obsidianmd/no-static-styles-assignment", "no-console", "no-restricted-globals",
				"@typescript-eslint/no-restricted-imports", "no-alert", "@typescript-eslint/no-deprecated",
				"@typescript-eslint/no-explicit-any", "@microsoft/sdl/no-document-write", "no-eval",
				"@microsoft/sdl/no-inner-html", "obsidianmd/no-nodejs-modules",
			],
		},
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
