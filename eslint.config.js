import obsidianmd from "eslint-plugin-obsidianmd";

export default [
	...obsidianmd.configs.recommended,
	{
		ignores: ["main.js", "node_modules/**", "*.mjs", "eslint.config.js"],
	},
];
