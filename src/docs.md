# Noridoc: src

Path: @/src

### Overview

- TypeScript source for the Gallery Callout Obsidian plugin, bundled by esbuild into the repo-root `main.js` that Obsidian actually loads.
- Split along a DOM/no-DOM line: `options.ts` and `insert.ts` are pure, Obsidian-free functions; `main.ts`, `enhance.ts`, `settings.ts`, `lightbox.ts` touch the DOM or the Obsidian API.
- JavaScript here only does what CSS cannot — the actual grid/masonry/carousel layout lives in `@/styles.css`, keyed off `data-callout="gallery"` and `data-callout-metadata` attributes this code never has to set (Obsidian's own callout renderer emits them).

### How it fits into the larger codebase

- `@/styles.css` is the senior partner: it owns all layout and reads `--gc-*` custom properties. This folder's job is to publish state CSS can't derive on its own (parsed option tokens, theme-measured padding corrections, per-callout DOM like carousel nav/dots) and to add interactivity CSS can't provide (lightbox, carousel paging, keyboard nav).
- `@/test/options.test.ts` and `@/test/insert.test.ts` unit-test the pure modules directly; nothing in this folder that touches the DOM is unit-tested — that's exercised manually in Obsidian.
- `manifest.json`/`versions.json` at the repo root declare the `minAppVersion` this code must stay compatible with; `settings.ts`'s `requireApiVersion` branch exists because of that floor.
- `@/docs/superpowers` holds the historical design specs/plans this code was built from; treat this folder's docs as the current state, those as history.

### Core Implementation

- **`main.ts`** — plugin entry (`onload`/settings load-save). Registers one capture-phase `click` listener on `document` that first tries `handleCarouselControlClick` (from `enhance.ts`), then falls through to the lightbox open logic. Also registers capture-phase `scroll`/`scrollend` listeners (scroll doesn't bubble, so capture is the only way to catch it at the document level) that call `updateCarouselDots`. `workspace.on("window-open")` re-registers the same three listeners on every pop-out window's own document — the lightbox itself stays main-window-only (its overlay is built on the main `document.body`). Also registers the `insert-gallery` and `selection-to-gallery` editor commands, built from pure helpers in `insert.ts`.
- **`enhance.ts`** — the `MarkdownPostProcessor` (`galleryPostProcessor`) that attaches a `GalleryEnhancer` (`MarkdownRenderChild`) to each rendered gallery callout. `GalleryEnhancer.onload` hides the auto-generated "Gallery" title, wraps items needing captions in `.gc-item`/`.gc-caption`, and — for carousel mode — builds nav button (`.gc-nav`) and dot (`.gc-dot`) DOM with **no attached listeners**. Also exports the delegated handlers `handleCarouselControlClick` and `updateCarouselDots` that `main.ts` registers at the document level, plus `applyGalleryPadState`/`clearGalleryPadState` (theme padding correction via a hidden probe callout) and the cleanup functions `unenhanceCallout`/`cleanupEnhancedGalleries`.
- **`options.ts`** — pure token parsing (`parseGalleryMeta`, mirrored by `MODE_PRECEDENCE` against the stylesheet's cascade order), `deriveCaption` (suppresses auto-filled filename/URL alt text), `balancedPadding` (theme padding-correction math), and `carouselIndex` (scroll-offset → page index, used by both the click handler and the scroll-sync handler so they agree).
- **`insert.ts`** — pure functions behind the two editor commands: `GALLERY_SCAFFOLD`, `extractImageEmbeds` (filters a selection down to image-only embeds by extension), `buildGalleryCallout`.
- **`settings.ts`** — the `GallerySettings` interface/defaults, `applySettingsToBody`/`clearBodyState` (publish plugin-wide defaults as `body` classes and `--gc-*-default` vars), and `GallerySettingTab`. The tab is dual-path: `getSettingDefinitions()` is one declarative list of settings, rendered either by the Obsidian 1.13+ built-in declarative renderer (`super.display()`, searchable in Obsidian's settings search) or, below that API floor, by `renderDefinitions()` walking the same list imperatively. `setControlValue` is the single write path for both branches, persisting via `plugin.saveSettings()`.
- **`lightbox.ts`** — a standalone `Lightbox` class (no Obsidian API beyond `setIcon`) managing one overlay, keyboard nav (arrows/Escape), and a prev/next/counter UI. Instantiated once per plugin instance and reused across opens.

### Things to Know

- **Carousel controls are delegated, not per-element.** Live Preview clones rendered callout DOM for the visible editor view: classes/attributes on the clone survive, but element references and listeners attached to the *original* (post-processed) elements do not reach it. `GalleryEnhancer.buildCarouselControls` therefore only builds `.gc-nav`/`.gc-dot` DOM; the actual click/scroll behavior lives in the exported `handleCarouselControlClick`/`updateCarouselDots` functions, registered once per window document (main + each pop-out) in `main.ts`, so they act on whichever clone the user is actually looking at.
- **Carousel paging is instant, not smooth.** Chromium cancels `behavior: "smooth"` programmatic scrolls entirely on `scroll-snap-type: mandatory` containers (the scroll silently never happens), so `handleCarouselControlClick` uses an instant `scrollTo` and updates the active dot synchronously from the known target index rather than waiting on a scroll event.
- **Same clone trap governs theme padding correction.** `applyGalleryPadState` can't fix asymmetric theme padding with inline styles on a callout's content element for the same reason (clones drop them); it measures once via a hidden probe and publishes the correction as body-level class + CSS variable pairs (`gc-titleless-pad`/`gc-pad-bottom`), which do reach clones. Re-run on the workspace `css-change` event to track theme switches.
- **Cleanup is two-tier and easy to under-cover.** `MarkdownRenderChild.onunload` (→ `unenhanceCallout`) fires only on DOM detachment (note close/re-render), never on plugin disable, so `main.ts`'s `onload` also registers `cleanupEnhancedGalleries` as a full-document sweep on unload. Any new DOM or class the enhancer adds must be reversed in `unenhanceCallout` or disabling the plugin leaves it orphaned in open notes.
- **Auto-title hiding is a documented heuristic, not detection.** `hideAutoTitle` matches the exact string "Gallery" because Obsidian's auto-fill and a deliberately typed title of that exact text are indistinguishable from the rendered DOM; see the README's "Known limitations".
- **`MODE_PRECEDENCE` must track the stylesheet.** When a callout carries multiple mode tokens, `parseGalleryMeta` resolves to the same mode the CSS cascade would render (carousel beats masonry beats grid, per source order in `@/styles.css`) — if the stylesheet's rule order changes, this list must change with it or JS-derived state (e.g. whether carousel controls get built) will disagree with what's on screen.
- **Settings tab must render identically on both API paths** — `getSettingDefinitions()` is the one place new settings get added; both the 1.13+ declarative path and the imperative fallback consume it, so a new control type needs a case in `renderDefinitions` too.

Created and maintained by Nori.
