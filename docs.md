# Noridoc: gallery-callout (repo root)

Path: @/

### Overview

- Obsidian plugin that turns an image-only callout of the vault's active type (`gallery` by default) into a grid, masonry or carousel gallery with a lightbox.
- The repo root is the plugin folder. Obsidian loads `main.js` (built), `manifest.json` and `styles.css` from it.
- `@/styles.css` owns the layouts. `@/src` decides which callouts are galleries and adds what CSS cannot do.

### How it fits into the larger codebase

- `@/src` holds the TypeScript source. See `@/src/docs.md`.
- `@/styles.css` keys every gallery rule off `.gc-gallery`, the marker that `@/src/enhance.ts` sets on callouts it owns. Option tokens come from Obsidian's `data-callout-metadata` attribute and match without case. `.gc-lone` marks a gallery with one item.
- `@/test` covers the pure modules (`options.test.ts`, `insert.test.ts`) and the stylesheet's selectors and column maths (`styles.test.ts`). No test renders a DOM.
- `@/test/fixtures` holds a synthetic vault and the protocol for manual checks in Obsidian.
- `@/docs/publishing.md` describes the release and directory submission. `@/docs/img` holds the README screenshots.
- `@/docs/superpowers` is history. Current behavior is described in `README.md`, `CLAUDE.md` and these `docs.md` files.

### Core Implementation

- Build: `esbuild.config.mjs` bundles `src/main.ts` into `main.js`. `npm run dev` watches. `npm run build` checks types and creates the production bundle.
- Version: `npm version` runs `version-bump.mjs`, which syncs `manifest.json` and `versions.json`.
- Release: pushing a tag triggers `@/.github/workflows/release.yml`, which builds and creates a draft release with `main.js`, `manifest.json` and `styles.css`.
- Settings: Obsidian writes `data.json` at runtime through `saveSettings` in `@/src/main.ts`. It is untracked.

### Things to Know

- Most visual changes belong in `@/styles.css`. Run `npx vitest run test/styles.test.ts` after each one.
- Reload the plugin in Obsidian after a rebuild. Check Reading view and Live Preview separately.
- `README.md` is the authoritative list of options, known limitations and tested Obsidian versions. Update it when behavior changes instead of repeating the list here.

Created and maintained by Nori.
