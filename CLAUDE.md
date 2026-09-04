# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An Obsidian plugin that turns a `> [!gallery]` callout of ordinary image embeds into a grid, masonry, or carousel gallery with a lightbox. Layout options come from space-separated tokens in the callout metadata (`> [!gallery|masonry 4 tall]`); the `plain` token strips the callout chrome (CSS-only, unknown to `options.ts`, and the theme-padding correction rules explicitly skip it).

## Commands

- `npm run dev` — esbuild watch mode, rebuilds `main.js` on change
- `npm run build` — typecheck (`tsc -noEmit`) + production esbuild bundle
- `npm test` — run all tests (vitest); single file: `npx vitest run test/options.test.ts`; single test: `npx vitest run -t "<name>"`
- `npm run lint` — eslint over `src/` (includes `eslint-plugin-obsidianmd` rules)

The repo root is itself the plugin folder: `main.js` (built, untracked) + `manifest.json` + `styles.css` are what Obsidian loads, and `data.json` is the live settings file written by Obsidian — the repo is used directly inside a dev vault's `.obsidian/plugins/`. Manual testing happens in Obsidian (reload the plugin after rebuilding).

Releases: pushing a git tag triggers `.github/workflows/release.yml`, which builds and creates a draft GitHub release with `main.js`, `manifest.json`, `styles.css`. `npm version` runs `version-bump.mjs` to sync `manifest.json` and `versions.json`.

## Architecture

**CSS-first is the core design principle.** All layout (grid columns, masonry, carousel scroll-snap) lives in `styles.css`, keyed entirely off attributes Obsidian's own callout renderer already emits: `data-callout="gallery"` and `data-callout-metadata="<tokens>"` (matched with `[data-callout-metadata~="grid"]`-style selectors that set `--gc-*` custom properties). JavaScript only adds what CSS cannot. Consequence: galleries degrade gracefully with the plugin disabled, and layout changes usually mean editing `styles.css`, not TypeScript.

**Two-level defaulting.** Per-callout tokens win via attribute selectors setting `--gc-columns`/`--gc-thumb-height`; plugin-wide defaults are applied as `body` classes (`gc-mode-*`, `gc-thumb-captions`) and `--gc-*-default` variables by `applySettingsToBody()` (`src/settings.ts`). CSS fallback chains like `var(--gc-columns, var(--gc-columns-default, 3))` tie the two together. The single-image rule (`.callout-content:has(> p:only-child > …:only-child)`) piggybacks on the same variables — `--gc-columns: 1` plus `--gc-thumb-height: auto` — rather than overriding layout properties, so it never has to out-specify the grid/masonry rules; it is scoped away from carousel because carousel's `calc(var(--gc-thumb-height) * 2)` needs a length. Any JS that derives the effective mode must agree with CSS: `MODE_PRECEDENCE` in `src/options.ts` deliberately mirrors the stylesheet's source order for conflicting mode tokens — keep them in sync.

**The JS layer** (`src/`):

- `main.ts` — plugin entry. Registers a single **capture-phase** click listener on `document` that handles carousel nav/dot clicks first, then the lightbox; capture is required to pre-empt Obsidian's own bubble-phase image click handler (which opens the native mobile image viewer). Don't move it to bubble phase. Also delegates capture-phase `scroll` + `scrollend` for carousel dot sync (scroll doesn't bubble; capture still observes it), re-registers the carousel handlers on each pop-out window via `workspace.on("window-open")`, and registers the two editor commands (insert scaffold, selection → gallery).
- `insert.ts` — pure functions behind the commands (scaffold constant, image-embed extraction, callout building). DOM-free and unit-tested like `options.ts`.
- `enhance.ts` — `MarkdownPostProcessor` + `GalleryEnhancer` (a `MarkdownRenderChild`) that adds what CSS can't: carousel prev/next buttons and paging dots (DOM only — their *behavior* lives in the delegated document-level handlers `handleCarouselControlClick`/`updateCarouselDots`, exported from here), caption wrappers (`.gc-item`/`.gc-caption`), and hiding Obsidian's auto-generated "Gallery" title (exact-string heuristic, documented limitation).
- `lightbox.ts` — standalone overlay class, no Obsidian API beyond `setIcon`.
- `options.ts` — pure functions (token parsing, caption derivation, carousel index math). Like `insert.ts`, kept DOM-free so it stays testable without mocking Obsidian — new pure logic belongs in one of these.
- `settings.ts` — settings interface, body-state application, settings tab. The tab is declarative (`getSettingDefinitions()`, Obsidian 1.13+ settings search) with an imperative `display()` fallback that walks the same definitions on pre-1.13 — keep both paths rendering identically. The body-state class for the lightbox setting is `gc-lightbox-enabled`, deliberately NOT `gc-lightbox`: that's the lightbox overlay's own class, and reusing it on `body` breaks the overlay styling and the click handler's inside-lightbox guard.

**Live Preview clones rendered callout DOM (critical trap):** classes and attributes added by the post-processor survive the clone, but element references, event listeners, and later inline-style writes on the enhancer's original elements do NOT reach the visible clone. Two consequences, both load-bearing: (1) never fix rendering issues by writing inline styles from a `MarkdownRenderChild` after load — publish body-level state (class + CSS variable) and let the stylesheet apply it, as `applyGalleryPadState()` (`src/enhance.ts`) does for gallery padding under asymmetric themes (measured via a hidden probe, re-measured on the workspace `css-change` event); (2) never attach per-element listeners to enhancer-built DOM — delegate at the document level keyed off classes, as the carousel controls do (`handleCarouselControlClick`/`updateCarouselDots`).

**Smooth scrolling is dead on the carousel (browser gotcha):** Chromium cancels smooth *programmatic* scrolling (`behavior: "smooth"`) on `scroll-snap-type: mandatory` containers — the position simply never changes. Carousel paging must stay instant; the mandatory snap settles the exact position, and the click handler updates the active dot synchronously rather than waiting for scroll events.

**Cleanup contract (easy to get wrong):** `MarkdownRenderChild.onunload` fires only on DOM detachment (note close / re-render), *not* on plugin disable. So teardown is two-tier: `unenhanceCallout()` handles one callout on detach, and `cleanupEnhancedGalleries()` sweeps every open note on plugin unload (registered in `main.ts` `onload`). Any new DOM the enhancer creates, or class it adds, must be undone in `unenhanceCallout()`, or disabling the plugin leaves orphaned unstyled DOM in open notes.

## Notes

- `docs/superpowers/` holds design notes, specs, and implementation plans from prior work sessions.
- Known limitations (auto-title heuristic, masonry ignoring height token, pop-out window gaps) are documented in README "Known limitations" — keep that section accurate when behavior changes.
