# Noridoc: gallery-callout (repo root)

Path: @/

### Overview

- Obsidian plugin ("Gallery Callout") turning a `> [!gallery]` callout of ordinary image embeds into a grid, masonry, or carousel gallery with a lightbox.
- The repo root doubles as the plugin folder itself: `main.js` (built), `manifest.json`, and `styles.css` are what Obsidian loads, and this repo is symlinked/used directly inside a dev vault's `.obsidian/plugins/`.
- Design principle across the whole codebase: CSS-first. Layout lives in `@/styles.css`; TypeScript in `@/src` only adds what CSS structurally cannot.

### How it fits into the larger codebase

- `@/src` is the only folder with build logic (see `@/src/docs.md`); everything else here is packaging, build tooling, or documentation.
- `@/styles.css` is not part of `src/` but is the senior partner to it — it owns all responsive/grid/masonry/carousel layout, keyed off `data-callout="gallery"` and `data-callout-metadata` attributes that Obsidian's own callout renderer emits (no JS needed to set them). `src/`'s job is to publish state CSS can't compute itself (parsed tokens, theme-measured padding, carousel nav/dot DOM) and add pure-JS interactivity (lightbox, carousel click/scroll behavior).
- `@/test` unit-tests only the DOM-free modules in `src/` (`options.ts`, `insert.ts`) with vitest; everything DOM/Obsidian-API-touching is exercised manually in Obsidian.
- `@/docs/superpowers` holds historical design specs, plans, and spike notes from prior work sessions — treat those as a record of past intent, not current ground truth (that's `README.md`, `CLAUDE.md`, and this file's tree).
- `@/docs/publishing.md` and `@/docs/img` support the community-plugin submission and the README's screenshots respectively.

### Core Implementation

- Build pipeline: `esbuild.config.mjs` bundles `src/main.ts` into `main.js` (dev watch via `npm run dev`, typecheck + production bundle via `npm run build`). `version-bump.mjs` syncs `manifest.json`/`versions.json` on `npm version`.
- Release: pushing a git tag triggers `@/.github/workflows/release.yml`, which runs `npm run build` and creates a draft GitHub release containing `main.js`, `manifest.json`, `styles.css` — the exact triple a manual installer or BRAT would fetch.
- `data.json` is the live settings file Obsidian writes at runtime (via `GallerySettingTab`/`saveSettings` in `@/src/settings.ts`) — not hand-edited, and only meaningful inside a running dev vault.
- `README.md`'s "Known limitations" section is the authoritative list of documented, deliberate trade-offs (auto-title heuristic, masonry ignoring the height token, pop-out window gaps, instant-not-animated carousel paging) — keep it in sync when behavior in `src/` changes rather than duplicating that list here.

### Things to Know

- Because layout is CSS-first, most visual changes are made in `@/styles.css`, not TypeScript; `@/src/docs.md` covers where JS *is* required and why.
- The repo being used directly as a vault plugin folder means manual testing requires reloading the plugin in Obsidian after every rebuild — there's no hot-reload of TypeScript changes without the `.hotreload` file already present at the root.
- `eslint.config.mjs` includes `eslint-plugin-obsidianmd`, which enforces Obsidian-specific API-usage rules on top of standard TypeScript lint rules — run `npm run lint` before considering `src/` changes done.

Created and maintained by Nori.
