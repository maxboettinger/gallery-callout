# gallery-callout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Obsidian plugin that renders a `> [!gallery]` callout of ordinary image embeds as a grid, masonry, or carousel gallery with a lightbox.

**Architecture:** CSS-first — all layout lives in `styles.css` keyed off `data-callout="gallery"` / `data-callout-metadata` attributes (identical in Reading view and Live Preview). JS is a thin enhancement layer: one document-level delegated click handler for the lightbox, and a markdown post-processor that only adds carousel arrows/dots and thumbnail captions. Settings defaults reach CSS via body classes and CSS custom properties.

**Tech Stack:** TypeScript ~5.8, esbuild 0.25.x, ESLint 9 + `eslint-plugin-obsidianmd`, vitest (pure-logic tests only), Obsidian API (`minAppVersion: 1.6.0`).

**Spec:** `docs/superpowers/specs/2026-07-21-gallery-callout-design.md` (read it first).

## Global Constraints

- Plugin id `gallery-callout`; `isDesktopOnly: false`; `minAppVersion: "1.6.0"`.
- No `innerHTML`/`outerHTML`/`insertAdjacentHTML` — build DOM only with Obsidian's `createEl`/`createDiv`/`createSpan` helpers.
- No injected `<style>` tags; all styling in `styles.css`; only Obsidian CSS variables for colors/spacing (`--text-muted`, `--radius-s`, `--size-4-2`, …). Exception: CSS **custom properties** (`--gc-*`) set on `document.body` from settings are allowed.
- Everything registered through `this.registerDomEvent` / `this.registerEvent` / `ctx.addChild` so it dies with the plugin. Overlay must be removed on unload.
- UI strings in sentence case (guideline + eslint rule).
- All post-processor work must be idempotent and cheap. **Corrected by Task 2 spike (see `docs/superpowers/notes/2026-07-21-spike-findings.md`):** Live Preview does NOT rebuild the callout widget on mere cursor enter/leave — the same DOM node (and any enhancement children added to it) persists across cursor-only movement. The widget is only torn down and rebuilt (re-running the post-processor on fresh content) when the callout's underlying source text actually changes (e.g. editing a line inside it). Idempotency still matters (defensive coding, and because Reading View and Live Preview appear to share/cache the same rendered block), but it is not exercised by cursor movement alone.
- Dev vault: `/Users/max/Documents/maxnet_remote` (the user's live vault — create only clearly-named test notes, delete them in Task 10; never touch other notes).
- Verification tooling: the **obsidian-cli skill** (invoke `Skill(obsidian-cli)` for exact commands: plugin reload, error capture, JS eval, DOM inspection, screenshots). Use it in every "verify in vault" step.
- Commit after every task (conventional commits: `feat:`, `test:`, `docs:`, `chore:`, `ci:`).

## File structure (final)

```
gallery-callout/
├── manifest.json            # plugin manifest
├── versions.json            # version → minAppVersion map
├── package.json / package-lock.json
├── tsconfig.json
├── esbuild.config.mjs       # bundler (src/main.ts → main.js)
├── eslint.config.js         # flat config + eslint-plugin-obsidianmd
├── version-bump.mjs         # npm version hook
├── styles.css               # ALL layout + lightbox + controls styling
├── LICENSE                  # MIT
├── README.md
├── .gitignore
├── .hotreload               # empty marker for pjeby/hot-reload
├── .github/workflows/release.yml
├── src/
│   ├── main.ts              # plugin class; wires everything
│   ├── options.ts           # PURE: token parsing + caption derivation (unit-tested)
│   ├── settings.ts          # settings model, tab, body-state application
│   ├── lightbox.ts          # Lightbox overlay class
│   └── enhance.ts           # post-processor + GalleryEnhancer render child
└── test/
    └── options.test.ts      # vitest
```

---

### Task 1: Scaffold, build pipeline, loadable plugin in the vault

**Files:**
- Create: `package.json`, `tsconfig.json`, `esbuild.config.mjs`, `version-bump.mjs`, `manifest.json`, `versions.json`, `eslint.config.js`, `.gitignore`, `LICENSE`, `README.md`, `styles.css` (empty stub), `src/main.ts`, `.hotreload`
- Also: symlink repo into vault, install pjeby/hot-reload plugin into vault.

**Interfaces:**
- Consumes: nothing.
- Produces: `GalleryCalloutPlugin` (default export of `src/main.ts`) — later tasks extend `onload`. Working `npm run build` producing `main.js` at repo root, live-reloading in the vault.

- [ ] **Step 1: Write scaffold files**

`package.json`:

```json
{
  "name": "gallery-callout",
  "version": "0.1.0",
  "description": "Turn a callout of ordinary image embeds into a grid, masonry, or carousel gallery with a lightbox.",
  "main": "main.js",
  "scripts": {
    "dev": "node esbuild.config.mjs",
    "build": "tsc -noEmit -skipLibCheck && node esbuild.config.mjs production",
    "test": "vitest run",
    "lint": "eslint src",
    "version": "node version-bump.mjs && git add manifest.json versions.json"
  },
  "keywords": ["obsidian", "obsidian-plugin", "gallery"],
  "author": "Max Boettinger",
  "license": "MIT",
  "devDependencies": {
    "@eslint/js": "^9.39.0",
    "@types/node": "^22",
    "builtin-modules": "^5.0.0",
    "esbuild": "0.25.5",
    "eslint": "^9.39.0",
    "eslint-plugin-obsidianmd": "^0.4.0",
    "obsidian": "latest",
    "tslib": "^2.8.1",
    "typescript": "^5.8.3",
    "typescript-eslint": "^8.59.0",
    "vitest": "^3.2.0"
  }
}
```

`manifest.json`:

```json
{
  "id": "gallery-callout",
  "name": "Gallery Callout",
  "version": "0.1.0",
  "minAppVersion": "1.6.0",
  "description": "Turn a callout of ordinary image embeds into a grid, masonry, or carousel gallery with a lightbox.",
  "author": "Max Boettinger",
  "isDesktopOnly": false
}
```

`versions.json`:

```json
{
  "0.1.0": "1.6.0"
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "inlineSourceMap": true,
    "inlineSources": true,
    "module": "ESNext",
    "target": "ES2022",
    "allowJs": true,
    "noImplicitAny": true,
    "strict": true,
    "moduleResolution": "Bundler",
    "importHelpers": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "lib": ["DOM", "ES2022"]
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
```

`esbuild.config.mjs`:

```js
import esbuild from "esbuild";
import process from "process";
import builtins from "builtin-modules";

const banner = `/*
Bundled by esbuild. Source: https://github.com/maxboettinger/gallery-callout
*/`;

const prod = process.argv[2] === "production";

const context = await esbuild.context({
	banner: { js: banner },
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: [
		"obsidian",
		"electron",
		"@codemirror/autocomplete",
		"@codemirror/collab",
		"@codemirror/commands",
		"@codemirror/language",
		"@codemirror/lint",
		"@codemirror/search",
		"@codemirror/state",
		"@codemirror/view",
		"@lezer/common",
		"@lezer/highlight",
		"@lezer/lr",
		...builtins,
	],
	format: "cjs",
	target: "es2022",
	logLevel: "info",
	sourcemap: prod ? false : "inline",
	treeShaking: true,
	outfile: "main.js",
});

if (prod) {
	await context.rebuild();
	process.exit(0);
} else {
	await context.watch();
}
```

`version-bump.mjs`:

```js
import { readFileSync, writeFileSync } from "fs";

const targetVersion = process.env.npm_package_version;

const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const { minAppVersion } = manifest;
manifest.version = targetVersion;
writeFileSync("manifest.json", JSON.stringify(manifest, null, "\t"));

const versions = JSON.parse(readFileSync("versions.json", "utf8"));
versions[targetVersion] = minAppVersion;
writeFileSync("versions.json", JSON.stringify(versions, null, "\t"));
```

`eslint.config.js` (if `obsidianmd.configs.recommended` doesn't exist in the installed version, check `node_modules/eslint-plugin-obsidianmd/README.md` and mirror the current obsidian-sample-plugin config — the shape below is the documented one as of 07/2026):

```js
import obsidianmd from "eslint-plugin-obsidianmd";

export default [
	...obsidianmd.configs.recommended,
	{
		ignores: ["main.js", "node_modules/**", "*.mjs", "eslint.config.js"],
	},
];
```

`.gitignore`:

```
node_modules/
main.js
*.map
.DS_Store
data.json
```

(`data.json` matters: the repo is symlinked into the vault, so Obsidian writes plugin settings into the repo root.)

`src/main.ts`:

```ts
import { Plugin } from "obsidian";

export default class GalleryCalloutPlugin extends Plugin {
	async onload(): Promise<void> {
		// wiring added in later tasks
	}
}
```

`styles.css`: create with only a comment header `/* gallery-callout */`.

`LICENSE`: standard MIT text, `Copyright (c) 2026 Max Boettinger`.

`README.md` stub:

```markdown
# Gallery Callout

Turn a callout of ordinary image embeds into a grid, masonry, or carousel gallery with a lightbox. Work in progress — full docs on first release.
```

`.hotreload`: empty file (`touch .hotreload`).

- [ ] **Step 2: Install and build**

Run: `cd /Users/max/github/gallery-callout && npm install && npm run build`
Expected: exits 0; `main.js` exists at repo root. Commit `package-lock.json` (do NOT gitignore it — CI uses `npm ci`).

- [ ] **Step 3: Symlink into the vault + install hot-reload**

```bash
ln -s /Users/max/github/gallery-callout "/Users/max/Documents/maxnet_remote/.obsidian/plugins/gallery-callout"
mkdir -p "/Users/max/Documents/maxnet_remote/.obsidian/plugins/hot-reload"
curl -sL -o "/Users/max/Documents/maxnet_remote/.obsidian/plugins/hot-reload/main.js" https://github.com/pjeby/hot-reload/releases/latest/download/main.js
curl -sL -o "/Users/max/Documents/maxnet_remote/.obsidian/plugins/hot-reload/manifest.json" https://github.com/pjeby/hot-reload/releases/latest/download/manifest.json
```

- [ ] **Step 4: Enable both plugins and verify load**

Invoke `Skill(obsidian-cli)` for exact commands. Enable `hot-reload` and `gallery-callout`, then check the error log is clean and `gallery-callout` shows as enabled.
Expected: plugin enabled, zero errors captured.

- [ ] **Step 5: Commit**

```bash
cd /Users/max/github/gallery-callout && git add -A && git commit -m "chore: scaffold plugin (esbuild, tsc, eslint, vault symlink + hot-reload)"
```

---

### Task 2: Empirical spike — callout DOM + post-processor behavior in both modes

The architecture assumes (a) post-processors fire for callout widgets in Live Preview, and (b) a predictable DOM shape. Verify both before building on them. **This task's findings may adjust the CSS selectors in Task 5 — if the observed DOM differs from what Task 5 assumes, update Task 5's CSS to match reality and note the change in the findings doc.**

**Files:**
- Modify: `src/main.ts` (temporary logging — reverted at end of task)
- Create: `docs/superpowers/notes/2026-07-21-spike-findings.md`
- Create (vault): `/Users/max/Documents/maxnet_remote/gallery-callout-test.md`

**Interfaces:**
- Produces: verified facts for Tasks 5–8 (DOM shape, LP post-processor behavior), recorded in the findings doc.

- [ ] **Step 1: Add temporary spike logging to `onload`**

```ts
this.registerMarkdownPostProcessor((el, ctx) => {
	const isCallout = el.matches('.callout[data-callout="gallery"]');
	const found = isCallout ? [el] : Array.from(el.querySelectorAll('.callout[data-callout="gallery"]'));
	if (found.length === 0) return;
	console.log("[gc-spike]", {
		sourcePath: ctx.sourcePath,
		elIsCallout: isCallout,
		connected: el.isConnected,
		html: found[0].outerHTML.slice(0, 2000),
	});
});
```

- [ ] **Step 2: Create the vault test note**

Write `/Users/max/Documents/maxnet_remote/gallery-callout-test.md`:

````markdown
# gallery-callout test

> [!gallery]
> ![](https://picsum.photos/id/1015/600/400)
> ![[Bildschirmfoto 2026-07-07 um 09.26.01.png]]
> ![[Bildschirmfoto 2026-07-07 um 09.27.23.png|A real caption]]
> ![[does-not-exist.png]]
````

(If the screenshot files don't resolve, substitute any two image files that exist in the vault — find them with `ls` under the vault's attachment folders.)

- [ ] **Step 3: Observe in both view modes**

Using obsidian-cli: reload the plugin, open the test note in Reading view, capture console output; switch the note to Live Preview (source editing mode with LP), move the cursor into and out of the callout, capture console output again. Also dump the rendered callout's `outerHTML` in each mode via JS eval.
Record verbatim answers to:
1. Does the post-processor fire in Reading view? In Live Preview? On every cursor exit from the callout?
2. Is `el` the callout itself or an ancestor chunk, per mode?
3. Are consecutive image embeds inside one `<p>` (separated by `<br>`) or separate `<p>`s?
4. Exact classes/attrs of an internal embed before and after its `<img>` loads (`internal-embed`, `image-embed`, `is-loaded`, `alt`, `src`), and of a broken embed (`mod-empty`?).
5. How a remote `![](url)` renders (bare `<img>` in a `<p>`?), and what `alt` it carries.
6. What `data-callout-metadata` contains for `[!gallery|masonry 3 tall]` (add this variant to the test note if needed).
7. What the auto-generated `.callout-title-inner` text is for an untitled `> [!gallery]` ("Gallery"?).

- [ ] **Step 4: Write findings + revert spike code**

Write the answers to `docs/superpowers/notes/2026-07-21-spike-findings.md`. If any finding contradicts a later task's code (especially Task 5 CSS `display: contents` normalization or Task 7's LP assumption), edit that task in this plan file now and record the edit in the findings doc. Then `git checkout -- src/main.ts` (or manually remove the spike block).

- [ ] **Step 5: Commit**

```bash
git add docs docs/superpowers/notes && git commit -m "docs: spike findings — callout DOM + LP post-processor behavior"
```

---

### Task 3: Pure logic — option parsing and caption derivation (TDD)

**Files:**
- Create: `src/options.ts`
- Test: `test/options.test.ts`

**Interfaces:**
- Produces (used by Tasks 4, 6, 7, 8):
  - `type GalleryMode = "grid" | "masonry" | "carousel"`
  - `type ThumbHeight = "short" | "medium" | "tall"`
  - `interface GalleryOptions { mode: GalleryMode | null; columns: number | null; height: ThumbHeight | null }`
  - `parseGalleryMeta(meta: string | null | undefined): GalleryOptions`
  - `deriveCaption(alt: string | null, src: string | null): string`

- [ ] **Step 1: Write the failing tests**

`test/options.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { deriveCaption, parseGalleryMeta } from "../src/options";

describe("parseGalleryMeta", () => {
	it("returns all-null options for missing/empty metadata", () => {
		expect(parseGalleryMeta(null)).toEqual({ mode: null, columns: null, height: null });
		expect(parseGalleryMeta(undefined)).toEqual({ mode: null, columns: null, height: null });
		expect(parseGalleryMeta("  ")).toEqual({ mode: null, columns: null, height: null });
	});

	it("parses a single mode token", () => {
		expect(parseGalleryMeta("masonry").mode).toBe("masonry");
		expect(parseGalleryMeta("carousel").mode).toBe("carousel");
		expect(parseGalleryMeta("grid").mode).toBe("grid");
	});

	it("parses combined tokens in any order", () => {
		expect(parseGalleryMeta("tall masonry 4")).toEqual({ mode: "masonry", columns: 4, height: "tall" });
		expect(parseGalleryMeta("2 grid")).toEqual({ mode: "grid", columns: 2, height: null });
	});

	it("ignores unknown tokens and out-of-range columns", () => {
		expect(parseGalleryMeta("banana 9 1 7")).toEqual({ mode: null, columns: null, height: null });
	});

	it("is case-insensitive", () => {
		expect(parseGalleryMeta("Carousel TALL").mode).toBe("carousel");
		expect(parseGalleryMeta("Carousel TALL").height).toBe("tall");
	});
});

describe("deriveCaption", () => {
	it("returns empty string for missing or blank alt", () => {
		expect(deriveCaption(null, "a.png")).toBe("");
		expect(deriveCaption("   ", "a.png")).toBe("");
	});

	it("suppresses Obsidian's filename-echo alt on local embeds", () => {
		expect(deriveCaption("Pasted image 123.png", "attachments/Pasted image 123.png")).toBe("");
		expect(deriveCaption("Pasted image 123", "attachments/Pasted image 123.png")).toBe("");
		expect(deriveCaption("a.png", "a.png")).toBe("");
	});

	it("suppresses url-echo alt on remote images", () => {
		expect(deriveCaption("https://x.com/a.jpg", "https://x.com/a.jpg")).toBe("");
	});

	it("keeps real captions", () => {
		expect(deriveCaption("Login screen v2", "attachments/shot.png")).toBe("Login screen v2");
		expect(deriveCaption("Design mock", "https://x.com/a.jpg")).toBe("Design mock");
	});

	it("keeps alt when src is null", () => {
		expect(deriveCaption("Whatever", null)).toBe("Whatever");
	});
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run`
Expected: FAIL — cannot resolve `../src/options`.

- [ ] **Step 3: Implement `src/options.ts`**

```ts
export type GalleryMode = "grid" | "masonry" | "carousel";
export type ThumbHeight = "short" | "medium" | "tall";

export interface GalleryOptions {
	mode: GalleryMode | null;
	columns: number | null;
	height: ThumbHeight | null;
}

const MODES: readonly string[] = ["grid", "masonry", "carousel"];
const HEIGHTS: readonly string[] = ["short", "medium", "tall"];

/** Parse the space-separated option tokens from data-callout-metadata. Unknown tokens are ignored. */
export function parseGalleryMeta(meta: string | null | undefined): GalleryOptions {
	const opts: GalleryOptions = { mode: null, columns: null, height: null };
	if (!meta) return opts;
	for (const token of meta.trim().toLowerCase().split(/\s+/)) {
		if (MODES.includes(token)) opts.mode = token as GalleryMode;
		else if (HEIGHTS.includes(token)) opts.height = token as ThumbHeight;
		else if (/^[2-6]$/.test(token)) opts.columns = Number(token);
	}
	return opts;
}

/** Returns a human caption, or "" when alt is just the filename/url echo Obsidian auto-fills. */
export function deriveCaption(alt: string | null, src: string | null): string {
	const caption = alt?.trim() ?? "";
	if (!caption) return "";
	if (!src) return caption;
	const base = src.split("/").pop() ?? src;
	const noExt = base.replace(/\.[a-z0-9]+$/i, "");
	if (caption === src || caption === base || caption === noExt) return "";
	return caption;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run`
Expected: all tests PASS. Also run `npm run build` — still exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/options.ts test/options.test.ts package.json package-lock.json && git commit -m "feat: gallery option token parsing and caption derivation (TDD)"
```

---

### Task 4: Settings model, body state, settings tab

**Files:**
- Create: `src/settings.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `GalleryMode`, `ThumbHeight` from `src/options.ts`.
- Produces (used by Tasks 5–8):
  - `interface GallerySettings { defaultMode: GalleryMode; defaultColumns: number; defaultHeight: ThumbHeight; thumbCaptions: boolean; lightbox: boolean }`
  - `DEFAULT_SETTINGS: GallerySettings`
  - `applySettingsToBody(settings: GallerySettings): void` / `clearBodyState(): void`
  - `class GallerySettingTab extends PluginSettingTab`
  - `GalleryCalloutPlugin.settings` (public field) and `saveSettings()`.
  - Body contract for CSS: classes `gc-mode-grid|gc-mode-masonry|gc-mode-carousel`, `gc-thumb-captions`; custom props `--gc-columns-default` (number), `--gc-thumb-height-default` (px length).

- [ ] **Step 1: Implement `src/settings.ts`**

```ts
import { App, PluginSettingTab, Setting } from "obsidian";
import type { GalleryMode, ThumbHeight } from "./options";
import type GalleryCalloutPlugin from "./main";

export interface GallerySettings {
	defaultMode: GalleryMode;
	defaultColumns: number;
	defaultHeight: ThumbHeight;
	thumbCaptions: boolean;
	lightbox: boolean;
}

export const DEFAULT_SETTINGS: GallerySettings = {
	defaultMode: "grid",
	defaultColumns: 3,
	defaultHeight: "medium",
	thumbCaptions: false,
	lightbox: true,
};

const HEIGHT_PX: Record<ThumbHeight, string> = {
	short: "120px",
	medium: "180px",
	tall: "260px",
};

const MODE_CLASSES = ["gc-mode-grid", "gc-mode-masonry", "gc-mode-carousel"];

export function applySettingsToBody(settings: GallerySettings): void {
	const body = document.body;
	body.classList.remove(...MODE_CLASSES);
	body.classList.add(`gc-mode-${settings.defaultMode}`);
	body.classList.toggle("gc-thumb-captions", settings.thumbCaptions);
	body.style.setProperty("--gc-columns-default", String(settings.defaultColumns));
	body.style.setProperty("--gc-thumb-height-default", HEIGHT_PX[settings.defaultHeight]);
}

export function clearBodyState(): void {
	const body = document.body;
	body.classList.remove(...MODE_CLASSES, "gc-thumb-captions");
	body.style.removeProperty("--gc-columns-default");
	body.style.removeProperty("--gc-thumb-height-default");
}

export class GallerySettingTab extends PluginSettingTab {
	plugin: GalleryCalloutPlugin;

	constructor(app: App, plugin: GalleryCalloutPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Default layout")
			.setDesc("Used when the callout does not specify a mode token.")
			.addDropdown((d) =>
				d
					.addOptions({ grid: "Grid", masonry: "Masonry", carousel: "Carousel" })
					.setValue(this.plugin.settings.defaultMode)
					.onChange(async (value) => {
						this.plugin.settings.defaultMode = value as GalleryMode;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default columns")
			.setDesc("Grid and masonry column count when the callout does not specify one.")
			.addSlider((s) =>
				s
					.setLimits(2, 6, 1)
					.setDynamicTooltip()
					.setValue(this.plugin.settings.defaultColumns)
					.onChange(async (value) => {
						this.plugin.settings.defaultColumns = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default thumbnail height")
			.addDropdown((d) =>
				d
					.addOptions({ short: "Short", medium: "Medium", tall: "Tall" })
					.setValue(this.plugin.settings.defaultHeight)
					.onChange(async (value) => {
						this.plugin.settings.defaultHeight = value as ThumbHeight;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Captions under thumbnails")
			.setDesc("Show the image's alt or display text below each thumbnail.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.thumbCaptions).onChange(async (value) => {
					this.plugin.settings.thumbCaptions = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Open lightbox on click")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.lightbox).onChange(async (value) => {
					this.plugin.settings.lightbox = value;
					await this.plugin.saveSettings();
				})
			);
	}
}
```

- [ ] **Step 2: Wire into `src/main.ts`**

Replace the file with:

```ts
import { Plugin } from "obsidian";
import {
	applySettingsToBody,
	clearBodyState,
	DEFAULT_SETTINGS,
	GallerySettings,
	GallerySettingTab,
} from "./settings";

export default class GalleryCalloutPlugin extends Plugin {
	settings: GallerySettings = DEFAULT_SETTINGS;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new GallerySettingTab(this.app, this));
		applySettingsToBody(this.settings);
		this.register(() => clearBodyState());
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		applySettingsToBody(this.settings);
	}
}
```

- [ ] **Step 3: Build and verify in vault**

Run: `npm run build` — exits 0. Via obsidian-cli (hot-reload picks up `main.js` automatically, or force a reload): eval `document.body.classList.contains("gc-mode-grid")` → `true`, and `getComputedStyle(document.body).getPropertyValue("--gc-columns-default")` → `"3"`. Open the plugin's settings tab (screenshot) — five settings render. Toggle "Captions under thumbnails" and confirm `gc-thumb-captions` appears on body. Error log clean.

- [ ] **Step 4: Commit**

```bash
git add src && git commit -m "feat: settings model, tab, and body-state application"
```

---

### Task 5: CSS layouts — grid, masonry, carousel base, variants, broken-image chips

**Files:**
- Modify: `styles.css` (this task writes the layout section)
- Modify (vault): `gallery-callout-test.md` (extend to cover all variants)

**Interfaces:**
- Consumes: body contract from Task 4 (`gc-mode-*` classes, `--gc-columns-default`, `--gc-thumb-height-default`).
- Produces: attribute-driven layout contract used by Tasks 7–8; class hooks `.gc-item`, `.gc-caption`, `.gc-no-title` (styled here or in later tasks as noted).

**Note:** Cross-check every selector against the Task 2 findings doc first. The `display: contents` normalization below assumes embeds render inside `<p>` wrappers; if the spike showed otherwise, adjust and record.

- [ ] **Step 1: Write the layout CSS**

Append to `styles.css`:

```css
/* ===== Gallery callout: identity ===== */
.callout[data-callout="gallery"] {
	--callout-color: 128, 128, 128;
	--callout-icon: lucide-images;
	position: relative;
}

/* ===== Normalize content into layout items =====
   Consecutive embeds may share one <p> (split by <br>) or get one <p> each;
   display:contents flattens both shapes into direct grid/column/flex items. */
.callout[data-callout="gallery"] .callout-content > p {
	display: contents;
}
.callout[data-callout="gallery"] .callout-content br {
	display: none;
}
.callout[data-callout="gallery"] .callout-content .internal-embed.image-embed {
	display: block;
	overflow: hidden;
	border-radius: var(--radius-s);
}
.callout[data-callout="gallery"] .callout-content img {
	display: block;
	max-width: 100%;
	margin: 0;
	border-radius: var(--radius-s);
}

/* ===== Option tokens → variables ===== */
.callout[data-callout="gallery"][data-callout-metadata~="2"] { --gc-columns: 2; }
.callout[data-callout="gallery"][data-callout-metadata~="3"] { --gc-columns: 3; }
.callout[data-callout="gallery"][data-callout-metadata~="4"] { --gc-columns: 4; }
.callout[data-callout="gallery"][data-callout-metadata~="5"] { --gc-columns: 5; }
.callout[data-callout="gallery"][data-callout-metadata~="6"] { --gc-columns: 6; }
.callout[data-callout="gallery"][data-callout-metadata~="short"] { --gc-thumb-height: 120px; }
.callout[data-callout="gallery"][data-callout-metadata~="medium"] { --gc-thumb-height: 180px; }
.callout[data-callout="gallery"][data-callout-metadata~="tall"] { --gc-thumb-height: 260px; }

/* ===== Grid ===== */
.callout[data-callout="gallery"][data-callout-metadata~="grid"] .callout-content,
body.gc-mode-grid
	.callout[data-callout="gallery"]:not([data-callout-metadata~="masonry"]):not([data-callout-metadata~="carousel"])
	.callout-content {
	display: grid;
	grid-template-columns: repeat(var(--gc-columns, var(--gc-columns-default, 3)), minmax(0, 1fr));
	grid-auto-rows: var(--gc-thumb-height, var(--gc-thumb-height-default, 180px));
	gap: var(--size-4-2);
}
.callout[data-callout="gallery"][data-callout-metadata~="grid"] .callout-content :is(.internal-embed.image-embed, .gc-item),
.callout[data-callout="gallery"][data-callout-metadata~="grid"] .callout-content img,
body.gc-mode-grid
	.callout[data-callout="gallery"]:not([data-callout-metadata~="masonry"]):not([data-callout-metadata~="carousel"])
	.callout-content :is(.internal-embed.image-embed, .gc-item),
body.gc-mode-grid
	.callout[data-callout="gallery"]:not([data-callout-metadata~="masonry"]):not([data-callout-metadata~="carousel"])
	.callout-content img {
	width: 100%;
	height: 100%;
	object-fit: cover;
}

/* ===== Masonry ===== */
.callout[data-callout="gallery"][data-callout-metadata~="masonry"] .callout-content,
body.gc-mode-masonry
	.callout[data-callout="gallery"]:not([data-callout-metadata~="grid"]):not([data-callout-metadata~="carousel"])
	.callout-content {
	columns: var(--gc-columns, var(--gc-columns-default, 3));
	column-gap: var(--size-4-2);
}
.callout[data-callout="gallery"][data-callout-metadata~="masonry"]
	.callout-content :is(.internal-embed.image-embed, img, .gc-item),
body.gc-mode-masonry
	.callout[data-callout="gallery"]:not([data-callout-metadata~="grid"]):not([data-callout-metadata~="carousel"])
	.callout-content :is(.internal-embed.image-embed, img, .gc-item) {
	break-inside: avoid;
	width: 100%;
	margin-bottom: var(--size-4-2);
}

/* ===== Carousel ===== */
.callout[data-callout="gallery"][data-callout-metadata~="carousel"] .callout-content,
body.gc-mode-carousel
	.callout[data-callout="gallery"]:not([data-callout-metadata~="grid"]):not([data-callout-metadata~="masonry"])
	.callout-content {
	display: flex;
	gap: var(--size-4-2);
	overflow-x: auto;
	scroll-snap-type: x mandatory;
	scrollbar-width: thin;
	padding-bottom: var(--size-2-2);
}
.callout[data-callout="gallery"][data-callout-metadata~="carousel"]
	.callout-content :is(.internal-embed.image-embed, img, .gc-item),
body.gc-mode-carousel
	.callout[data-callout="gallery"]:not([data-callout-metadata~="grid"]):not([data-callout-metadata~="masonry"])
	.callout-content :is(.internal-embed.image-embed, img, .gc-item) {
	flex: 0 0 100%;
	scroll-snap-align: center;
	display: flex;
	align-items: center;
	justify-content: center;
	height: calc(var(--gc-thumb-height, var(--gc-thumb-height-default, 180px)) * 2);
}
.callout[data-callout="gallery"][data-callout-metadata~="carousel"] .callout-content img,
body.gc-mode-carousel
	.callout[data-callout="gallery"]:not([data-callout-metadata~="grid"]):not([data-callout-metadata~="masonry"])
	.callout-content img {
	max-width: 100%;
	max-height: 100%;
	width: auto;
	height: auto;
	object-fit: contain;
}

/* ===== Broken local embeds ===== */
/* Task 2 spike found the real class is .mod-empty-attachment (with .file-embed, no .image-embed), not bare .mod-empty. */
.callout[data-callout="gallery"] .callout-content .internal-embed.mod-empty-attachment {
	display: flex;
	align-items: center;
	justify-content: center;
	min-height: 60px;
	padding: var(--size-4-2);
	font-size: var(--font-ui-small);
	color: var(--text-muted);
	background: var(--background-secondary);
	border: 1px dashed var(--background-modifier-border);
	border-radius: var(--radius-s);
}

/* ===== Narrow screens ===== */
@media (max-width: 600px) {
	.callout[data-callout="gallery"] .callout-content {
		--gc-columns: 2;
	}
}
```

- [ ] **Step 2: Extend the vault test note to cover all variants**

Replace `gallery-callout-test.md` body with sections exercising: default `[!gallery]`, `[!gallery|masonry]`, `[!gallery|carousel]`, `[!gallery|grid 4 short]`, `[!gallery|masonry 2 tall]`, a titled gallery (`> [!gallery] My title`), one gallery mixing remote + local + a broken `![[does-not-exist.png]]`, and one embed with a real caption (`![[…|A real caption]]`). Use existing vault images + `https://picsum.photos/id/<n>/600/400` remotes with varied aspect ratios.

- [ ] **Step 3: Verify visually in both modes and themes**

Via obsidian-cli: screenshot the test note in Reading view and Live Preview; toggle dark/light theme and re-screenshot. Check: grid crops uniformly at 3 columns; `grid 4 short` shows 4 short columns; masonry preserves aspect ratios; carousel swipes/scroll-snaps; broken embed renders as a chip, not a giant empty block; nothing overflows the callout; colors follow the theme. Iterate on the CSS until all pass — pixel tweaks are expected here.

- [ ] **Step 4: Commit**

```bash
git add styles.css && git commit -m "feat: CSS layouts — grid, masonry, carousel, token variants, broken-embed chips"
```

---

### Task 6: Lightbox

**Files:**
- Create: `src/lightbox.ts`
- Modify: `src/main.ts`, `styles.css`

**Interfaces:**
- Consumes: `deriveCaption` (Task 3), `settings.lightbox` (Task 4).
- Produces: `class Lightbox { open(images: LightboxImage[], start: number): void; close(): void }` with `interface LightboxImage { src: string; caption: string }`.

- [ ] **Step 1: Implement `src/lightbox.ts`**

```ts
import { setIcon } from "obsidian";

export interface LightboxImage {
	src: string;
	caption: string;
}

export class Lightbox {
	private overlay: HTMLElement | null = null;
	private imageEl: HTMLImageElement | null = null;
	private captionEl: HTMLElement | null = null;
	private counterEl: HTMLElement | null = null;
	private images: LightboxImage[] = [];
	private index = 0;

	private readonly onKeyDown = (evt: KeyboardEvent): void => {
		if (evt.key === "Escape") this.close();
		else if (evt.key === "ArrowLeft") this.step(-1);
		else if (evt.key === "ArrowRight") this.step(1);
		else return;
		evt.preventDefault();
		evt.stopPropagation();
	};

	open(images: LightboxImage[], start: number): void {
		if (images.length === 0) return;
		this.close();
		this.images = images;
		this.index = Math.max(0, Math.min(start, images.length - 1));

		this.overlay = document.body.createDiv({ cls: "gc-lightbox" });
		this.overlay.addEventListener("click", (evt) => {
			if (evt.target === this.overlay) this.close();
		});

		this.imageEl = this.overlay.createEl("img", { cls: "gc-lightbox-image" });
		this.captionEl = this.overlay.createDiv({ cls: "gc-lightbox-caption" });
		this.counterEl = this.overlay.createDiv({ cls: "gc-lightbox-counter" });

		const close = this.overlay.createEl("button", {
			cls: "gc-lightbox-btn gc-lightbox-close",
			attr: { "aria-label": "Close" },
		});
		setIcon(close, "x");
		close.addEventListener("click", () => this.close());

		const multi = images.length > 1;
		if (multi) {
			const prev = this.overlay.createEl("button", {
				cls: "gc-lightbox-btn gc-lightbox-prev",
				attr: { "aria-label": "Previous image" },
			});
			setIcon(prev, "chevron-left");
			prev.addEventListener("click", () => this.step(-1));

			const next = this.overlay.createEl("button", {
				cls: "gc-lightbox-btn gc-lightbox-next",
				attr: { "aria-label": "Next image" },
			});
			setIcon(next, "chevron-right");
			next.addEventListener("click", () => this.step(1));
		}

		document.addEventListener("keydown", this.onKeyDown, true);
		this.show();
	}

	close(): void {
		document.removeEventListener("keydown", this.onKeyDown, true);
		this.overlay?.remove();
		this.overlay = null;
		this.images = [];
	}

	private step(delta: number): void {
		this.index = (this.index + delta + this.images.length) % this.images.length;
		this.show();
	}

	private show(): void {
		const current = this.images[this.index];
		if (!current || !this.imageEl || !this.captionEl || !this.counterEl) return;
		this.imageEl.src = current.src;
		this.captionEl.setText(current.caption);
		this.captionEl.toggleClass("gc-hidden", current.caption.length === 0);
		this.counterEl.setText(`${this.index + 1} / ${this.images.length}`);
		this.counterEl.toggleClass("gc-hidden", this.images.length < 2);
	}
}
```

(Listeners added inside the overlay don't need `registerDomEvent`: they die with the overlay element, and the plugin closes the overlay on unload.)

- [ ] **Step 2: Wire the delegated opener in `src/main.ts`**

Add imports and members:

```ts
import { deriveCaption } from "./options";
import { Lightbox } from "./lightbox";
```

In the class: `readonly lightbox = new Lightbox();`

In `onload()` (after `applySettingsToBody`):

```ts
this.register(() => this.lightbox.close());
this.registerDomEvent(document, "click", (evt) => this.onDocumentClick(evt));
```

New private method:

```ts
private onDocumentClick(evt: MouseEvent): void {
	if (!this.settings.lightbox) return;
	const target = evt.target;
	if (!(target instanceof HTMLImageElement)) return;
	const callout = target.closest<HTMLElement>('.callout[data-callout="gallery"]');
	if (!callout || target.closest(".gc-lightbox")) return;
	const imgs = Array.from(callout.querySelectorAll<HTMLImageElement>(".callout-content img"));
	if (imgs.length === 0) return;
	evt.preventDefault();
	evt.stopPropagation();
	const images = imgs.map((img) => ({
		src: img.currentSrc || img.src,
		caption: deriveCaption(img.getAttribute("alt"), sourcePathOf(img)),
	}));
	this.lightbox.open(images, Math.max(0, imgs.indexOf(target)));
}
```

Module-level helper in `main.ts`:

```ts
function sourcePathOf(img: HTMLImageElement): string | null {
	const embed = img.closest(".internal-embed");
	return embed?.getAttribute("src") ?? img.getAttribute("src");
}
```

- [ ] **Step 3: Lightbox CSS**

Append to `styles.css`:

```css
/* ===== Lightbox ===== */
.gc-hidden {
	display: none;
}
.gc-lightbox {
	position: fixed;
	inset: 0;
	z-index: var(--layer-modal);
	display: flex;
	align-items: center;
	justify-content: center;
	background-color: rgba(0, 0, 0, 0.85);
	cursor: zoom-out;
}
.gc-lightbox-image {
	max-width: 92vw;
	max-height: 86vh;
	object-fit: contain;
	border-radius: var(--radius-m);
	cursor: default;
}
.gc-lightbox-caption {
	position: absolute;
	bottom: var(--size-4-8);
	left: 50%;
	transform: translateX(-50%);
	max-width: 80vw;
	text-align: center;
	color: #fff;
	font-size: var(--font-ui-medium);
	text-shadow: 0 1px 3px #000;
}
.gc-lightbox-counter {
	position: absolute;
	top: var(--size-4-4);
	left: var(--size-4-4);
	color: rgba(255, 255, 255, 0.8);
	font-size: var(--font-ui-small);
}
.gc-lightbox-btn {
	position: absolute;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 40px;
	height: 40px;
	border: none;
	border-radius: 999px;
	background-color: rgba(0, 0, 0, 0.5);
	color: #fff;
	cursor: pointer;
}
.gc-lightbox-btn:hover {
	background-color: rgba(0, 0, 0, 0.75);
}
.gc-lightbox-prev {
	left: var(--size-4-4);
	top: 50%;
	transform: translateY(-50%);
}
.gc-lightbox-next {
	right: var(--size-4-4);
	top: 50%;
	transform: translateY(-50%);
}
.gc-lightbox-close {
	top: var(--size-4-4);
	right: var(--size-4-4);
}
```

- [ ] **Step 4: Build and verify in vault**

`npm run build` → 0. Via obsidian-cli on the test note (both view modes): click a grid image → overlay opens at that image; arrows and ←/→ cycle (wrapping); counter shows "n / m"; caption shows only for the embed with a real caption; Esc, click-outside, and × all close; disable "Open lightbox on click" in settings → click does nothing. Screenshot the open lightbox. Error log clean.

- [ ] **Step 5: Commit**

```bash
git add src styles.css && git commit -m "feat: lightbox overlay with delegated click handler, keyboard nav, captions"
```

---

### Task 7: Enhancement layer — post-processor, carousel arrows + dots, auto-title hiding

**Files:**
- Create: `src/enhance.ts`
- Modify: `src/main.ts`, `styles.css`

**Interfaces:**
- Consumes: `parseGalleryMeta` (Task 3), `GallerySettings` (Task 4), layout DOM contract (Task 5).
- Produces: `galleryPostProcessor(el: HTMLElement, ctx: MarkdownPostProcessorContext, settings: GallerySettings): void`; `galleryItems(content: HTMLElement): HTMLElement[]` (also used by Task 8); DOM added: `button.gc-nav.gc-prev/.gc-next`, `div.gc-dots > button.gc-dot`, class `gc-no-title` on the callout, marker class `gc-enhanced`.

- [ ] **Step 1: Implement `src/enhance.ts`**

```ts
import { MarkdownPostProcessorContext, MarkdownRenderChild, setIcon } from "obsidian";
import { parseGalleryMeta } from "./options";
import type { GallerySettings } from "./settings";

/** Top-level gallery items: internal-embed spans and bare remote imgs (not imgs inside embeds). */
export function galleryItems(content: HTMLElement): HTMLElement[] {
	return Array.from(content.querySelectorAll<HTMLElement>(".internal-embed, img")).filter(
		(el) => !(el instanceof HTMLImageElement && el.closest(".internal-embed"))
	);
}

export function galleryPostProcessor(
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext,
	settings: GallerySettings
): void {
	const callouts = el.matches('.callout[data-callout="gallery"]')
		? [el]
		: Array.from(el.querySelectorAll<HTMLElement>('.callout[data-callout="gallery"]'));
	for (const callout of callouts) {
		if (callout.hasClass("gc-enhanced")) continue;
		callout.addClass("gc-enhanced");
		ctx.addChild(new GalleryEnhancer(callout, settings));
	}
}

class GalleryEnhancer extends MarkdownRenderChild {
	constructor(
		containerEl: HTMLElement,
		private readonly settings: GallerySettings
	) {
		super(containerEl);
	}

	onload(): void {
		try {
			this.hideAutoTitle();
			const mode =
				parseGalleryMeta(this.containerEl.getAttribute("data-callout-metadata")).mode ??
				this.settings.defaultMode;
			if (mode === "carousel") this.buildCarouselControls();
		} catch (error) {
			console.error("gallery-callout: enhancement failed", error);
		}
	}

	private hideAutoTitle(): void {
		const inner = this.containerEl.querySelector(".callout-title-inner");
		if (inner?.textContent?.trim() === "Gallery") this.containerEl.addClass("gc-no-title");
	}

	private buildCarouselControls(): void {
		const content = this.containerEl.querySelector<HTMLElement>(".callout-content");
		if (!content) return;
		const count = galleryItems(content).length;
		if (count < 2) return;

		const prev = this.containerEl.createEl("button", {
			cls: "gc-nav gc-prev",
			attr: { "aria-label": "Previous image" },
		});
		setIcon(prev, "chevron-left");
		const next = this.containerEl.createEl("button", {
			cls: "gc-nav gc-next",
			attr: { "aria-label": "Next image" },
		});
		setIcon(next, "chevron-right");

		const dotsEl = this.containerEl.createDiv({ cls: "gc-dots" });
		const dots: HTMLElement[] = [];
		for (let i = 0; i < count; i++) {
			const dot = dotsEl.createEl("button", {
				cls: "gc-dot",
				attr: { "aria-label": `Go to image ${i + 1}` },
			});
			this.registerDomEvent(dot, "click", () =>
				content.scrollTo({ left: i * content.clientWidth, behavior: "smooth" })
			);
			dots.push(dot);
		}

		const currentIndex = (): number =>
			Math.round(content.scrollLeft / Math.max(1, content.clientWidth));
		const updateDots = (): void => {
			const i = currentIndex();
			dots.forEach((dot, di) => dot.toggleClass("gc-active", di === i));
		};
		updateDots();

		this.registerDomEvent(prev, "click", () =>
			content.scrollBy({ left: -content.clientWidth, behavior: "smooth" })
		);
		this.registerDomEvent(next, "click", () =>
			content.scrollBy({ left: content.clientWidth, behavior: "smooth" })
		);
		this.registerDomEvent(content, "scroll", updateDots);
	}
}
```

- [ ] **Step 2: Register in `src/main.ts`**

Add import: `import { galleryPostProcessor } from "./enhance";`
In `onload()`:

```ts
this.registerMarkdownPostProcessor((el, ctx) => galleryPostProcessor(el, ctx, this.settings));
```

- [ ] **Step 3: Controls CSS**

Append to `styles.css`:

```css
/* ===== Carousel controls + title hiding ===== */
.callout[data-callout="gallery"].gc-no-title > .callout-title {
	display: none;
}
.callout[data-callout="gallery"] .gc-nav {
	position: absolute;
	top: 50%;
	transform: translateY(-50%);
	z-index: 2;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 32px;
	height: 32px;
	border: none;
	border-radius: 999px;
	background-color: var(--background-primary);
	color: var(--text-normal);
	box-shadow: var(--shadow-s);
	cursor: pointer;
	opacity: 0.85;
}
.callout[data-callout="gallery"] .gc-nav:hover {
	opacity: 1;
}
.callout[data-callout="gallery"] .gc-prev {
	left: var(--size-4-2);
}
.callout[data-callout="gallery"] .gc-next {
	right: var(--size-4-2);
}
.callout[data-callout="gallery"] .gc-dots {
	display: flex;
	justify-content: center;
	gap: var(--size-2-2);
	padding-top: var(--size-2-2);
}
.callout[data-callout="gallery"] .gc-dot {
	width: 8px;
	height: 8px;
	padding: 0;
	border: none;
	border-radius: 50%;
	background-color: var(--background-modifier-border);
	cursor: pointer;
}
.callout[data-callout="gallery"] .gc-dot.gc-active {
	background-color: var(--text-accent);
}
```

- [ ] **Step 4: Build and verify in vault**

`npm run build` → 0. On the test note's carousel gallery, in Reading view AND Live Preview: arrows appear and page through slides; dots track scroll position and are clickable; swiping still works. Per the Task 2 spike, merely moving the cursor into and out of the callout in LP does NOT rebuild the widget (the same DOM persists, so this alone can't duplicate arrows/dots) — instead, edit a line inside the callout (e.g. add then remove a character) and confirm the widget rebuilds without duplicated arrows/dots (idempotency) and without console errors. Untitled galleries show no "Gallery" header; the titled one keeps its title.

- [ ] **Step 5: Commit**

```bash
git add src styles.css && git commit -m "feat: carousel arrows and dots via post-processor render child; hide auto callout title"
```

---

### Task 8: Thumbnail captions

**Files:**
- Modify: `src/enhance.ts`, `styles.css`

**Interfaces:**
- Consumes: `deriveCaption` (Task 3), `galleryItems` (Task 7), body class `gc-thumb-captions` (Task 4).
- Produces: DOM `span.gc-item > (embed|img) + span.gc-caption` wrapping; captions are ALWAYS added when non-empty, CSS shows them only when `body.gc-thumb-captions` is set (so the settings toggle applies instantly without re-render).

- [ ] **Step 1: Add caption wrapping to `GalleryEnhancer`**

In `src/enhance.ts`, import `deriveCaption` from `./options`. In `onload()`, before the carousel branch, add `this.wrapWithCaptions();`. New method:

```ts
private wrapWithCaptions(): void {
	const content = this.containerEl.querySelector<HTMLElement>(".callout-content");
	if (!content) return;
	for (const item of galleryItems(content)) {
		if (item.parentElement?.hasClass("gc-item")) continue;
		const alt = item.getAttribute("alt");
		const src = item.getAttribute("src");
		const caption = deriveCaption(alt, src);
		if (!caption) continue;
		const wrapper = createSpan({ cls: "gc-item" });
		item.replaceWith(wrapper);
		wrapper.appendChild(item);
		wrapper.createSpan({ cls: "gc-caption", text: caption });
	}
}
```

(`createSpan` is Obsidian's global DOM helper. Only items with a real caption get wrapped — unwrapped items keep the plain CSS path. Spans, not divs: the wrapper may live inside a `<p>`.)

- [ ] **Step 2: Caption CSS**

Append to `styles.css`:

```css
/* ===== Thumbnail captions ===== */
.callout[data-callout="gallery"] .gc-item {
	display: flex;
	flex-direction: column;
	gap: var(--size-2-1);
	min-width: 0;
}
.callout[data-callout="gallery"] .gc-item > .internal-embed.image-embed,
.callout[data-callout="gallery"] .gc-item > img {
	flex: 1 1 auto;
	min-height: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
}
.callout[data-callout="gallery"] .gc-caption {
	display: none;
	font-size: var(--font-ui-smaller);
	color: var(--text-muted);
	text-align: center;
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
body.gc-thumb-captions .callout[data-callout="gallery"] .gc-caption {
	display: block;
}
```

- [ ] **Step 3: Build and verify in vault**

`npm run build` → 0. With "Captions under thumbnails" ON: the embed with `|A real caption` shows its caption under the thumbnail in grid, masonry, and carousel; filename-echo embeds show none; toggling the setting hides/shows captions on already-rendered galleries instantly. Grid cells with captions don't overflow their rows. LP cursor-in/out doesn't duplicate wrappers. Error log clean.

- [ ] **Step 4: Commit**

```bash
git add src styles.css && git commit -m "feat: thumbnail captions from alt text, toggle applies live via body class"
```

---

### Task 9: Quality gate — lint, mobile emulation, edge cases

**Files:**
- Modify: whatever lint/verification flags (expect small fixes only)

**Interfaces:**
- Consumes: everything.
- Produces: clean `npm run build`, `npm test`, `npm run lint`; verified mobile emulation behavior.

- [ ] **Step 1: Run the full gate**

Run: `npm run build && npm test && npm run lint`
Expected: all exit 0. Fix any eslint-plugin-obsidianmd findings (sentence case, disallowed APIs, missing cleanup). If a rule misfires on a deliberate pattern (e.g. CSS custom props on body), add a targeted `eslint-disable-next-line` with a one-line justification comment.

- [ ] **Step 2: Mobile emulation + edge cases**

Via obsidian-cli JS eval: `this.app.emulateMobile(true)` (note: it persists — turn it back off after). Verify on the test note: layouts collapse to 2 columns under 600px, carousel swipes, lightbox opens/closes by tap, no console errors. Then `this.app.emulateMobile(false)`.
Edge cases to check (add to the test note if missing): gallery callout with zero images (renders as a normal callout, no errors); gallery with a single image (no arrows/dots/counter); a non-image line of text inside the gallery callout (doesn't destroy layout — text flows as a grid/column item; acceptable, but no exceptions thrown).

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "chore: lint clean, mobile emulation + edge-case fixes"
```

---

### Task 10: Release infrastructure, README, vault docs, handoff

**Files:**
- Create: `.github/workflows/release.yml`
- Modify: `README.md`
- Modify (vault): `90 - ⚙️ Utils/93 - Static/931 - Obsidian Definitions.md`
- Delete (vault): `gallery-callout-test.md` (keep a copy of its content in the repo README examples first)

**Interfaces:**
- Consumes: everything.
- Produces: tag-triggered draft-release workflow; complete user docs; vault docs updated per AGENTS.md policy.

- [ ] **Step 1: Release workflow**

`.github/workflows/release.yml`:

```yaml
name: Release Obsidian plugin

on:
  push:
    tags:
      - "*"

permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: "22.x"

      - name: Build plugin
        run: |
          npm ci
          npm run build

      - name: Create draft release
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          tag="${GITHUB_REF#refs/tags/}"
          gh release create "$tag" --title "$tag" --draft \
            main.js manifest.json styles.css
```

- [ ] **Step 2: Full README**

Rewrite `README.md` with: what it does (one paragraph + a screenshot placeholder to fill from the obsidian-cli screenshots taken in Tasks 5–8 — commit the actual PNGs under `docs/img/`), install via BRAT instructions, the full syntax table (modes, columns 2–6, short/medium/tall), caption behavior (alt/display text; filename echoes suppressed), settings reference, "How it works" section (CSS-first architecture, graceful degradation without the plugin), known limitations (auto-title "Gallery" hiding heuristic; LP enhancement caveat if the spike found one), license. State plainly: no network calls except images the user embeds; no telemetry; only reads/writes its own settings file.

- [ ] **Step 3: Update vault docs (required by AGENTS.md)**

Read `90 - ⚙️ Utils/93 - Static/931 - Obsidian Definitions.md` and `931 - Note Authoring Style.md` first; then append a concise section documenting the gallery callout convention in that note's existing style (a short table of option tokens + one example block + a pointer to `~/github/gallery-callout` as the source, noting the symlink install). Commit the vault change separately in the vault repo with message `docs(vault): document gallery callout convention (931 - Obsidian Definitions)`.

- [ ] **Step 4: Delete the vault test note, final gate**

Delete `/Users/max/Documents/maxnet_remote/gallery-callout-test.md`. Run `npm run build && npm test && npm run lint` one last time — all 0.

- [ ] **Step 5: Commit and hand off to Max**

```bash
git add -A && git commit -m "ci: release workflow; docs: full README"
```

Then print (do NOT run — Max runs external/irreversible apply steps himself) the exact commands to publish:

```bash
cd ~/github/gallery-callout
gh repo create gallery-callout --public --source=. --push
git tag 0.1.0 && git push origin 0.1.0   # triggers the draft-release workflow
# then: review + publish the draft release on GitHub → installable via BRAT (maxboettinger/gallery-callout)
```

---

## Self-review (done at plan time)

- **Spec coverage:** syntax/tokens → Tasks 3+5; grid/masonry/carousel → 5(+7); lightbox → 6; captions → 3+8; settings → 4; both view modes → verified in 5–8; error handling (mod-empty chips, try/catch, empty gallery) → 5, 7, 9; mobile → 9; scaffold/eslint/hot-reload → 1; spike risk → 2; release/BRAT/README → 10; vault docs policy → 10.
- **Placeholder scan:** eslint config shape and exact obsidian-cli commands are delegated to their authoritative local sources (installed package README / the skill) with explicit verify steps — deliberate, not TBDs.
- **Type consistency:** `GalleryOptions`/`parseGalleryMeta`/`deriveCaption`/`galleryItems`/`GallerySettings` names and signatures match across Tasks 3–8; body contract (`gc-mode-*`, `--gc-columns-default`, `--gc-thumb-height-default`, `gc-thumb-captions`) consistent between Tasks 4 and 5/8.
