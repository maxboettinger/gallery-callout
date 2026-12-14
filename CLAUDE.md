# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An Obsidian plugin that turns a callout of ordinary image embeds into a grid, masonry or carousel gallery with a lightbox. Each vault has one active callout type, `gallery` by default. Layout options are space-separated tokens in the callout metadata (`> [!gallery|masonry 4 tall]`).

## Commands

- `npm run dev`: esbuild watch mode, rebuilds `main.js` on change
- `npm run build`: typecheck (`tsc -noEmit`) and production bundle
- `npm test`: all tests (vitest). Single file: `npx vitest run test/options.test.ts`. Single test: `npx vitest run -t "<name>"`
- `npm run lint`: eslint over `src/` and `test/`, with the `eslint-plugin-obsidianmd` rules

Focused checks: `test/options.test.ts` for token, type, caption, paging and focus maths, `test/insert.test.ts` for the editor commands, `test/styles.test.ts` for any change to `styles.css`, the marker classes or the cleanup class list. No test renders a DOM. Check rendered behavior in Obsidian, separately in Reading view and Live Preview, with the fixture vault in `test/fixtures/` (protocol in its README). Never open a personal vault for this.

The repo root is itself the plugin folder. Obsidian loads `main.js` (built, untracked), `manifest.json` and `styles.css`, and writes settings to `data.json` (untracked). Reload the plugin after rebuilding.

Releases: pushing a git tag triggers `.github/workflows/release.yml`, which builds and creates a draft GitHub release. `npm version` runs `version-bump.mjs`, which syncs `manifest.json` and `versions.json`. Follow `docs/publishing.md`. Do not reuse or move the old `1.0.0` tag.

## Architecture

**Ownership comes first.** The plugin treats a callout only when its type is the active one and its body is image-only. `syncCalloutState()` (`src/enhance.ts`) decides this with `ownedItems()` and then sets `.gc-gallery` on the callout. Every gallery rule in `styles.css` and every delegated handler keys off that marker, never off `data-callout`. Anything else in the body (text, lists, note or PDF embeds, nested callouts) leaves the callout native. Nested callouts are judged on their own, so always resolve the nearest callout and its direct children. `ownedItems()` is the single item walk for ownership, captions, page counts and the viewer list.

Obsidian 1.6.2 renders a Markdown linked image as an empty anchor plus a sibling embed. That shape fails the ownership test and stays native. This is intended. Do not add a heuristic that guesses the link.

**Layout belongs in CSS.** Grid columns, masonry and carousel scroll-snap live in `styles.css`, selected by the marker, `[data-callout-metadata~="token" i]` and `--gc-*` variables. The ` i` flag is required because Obsidian keeps the author's case. TypeScript adds only what CSS cannot do. With the plugin disabled, galleries are ordinary callouts.

**Tokens.**

- `parseGalleryMeta()` (`src/options.ts`) reads mode, columns, height and `title`. `plain`, `tile` and `fit` are CSS-only.
- Mode precedence is carousel, then masonry, then grid. `MODE_PRECEDENCE` and the three canonical layout selectors in `styles.css` must agree. Mode-dependent rules copy one of those selectors verbatim, and `test/styles.test.ts` enforces it.
- Explicit tokens set `--gc-columns` and `--gc-thumb-height`. Defaults come from `body` (`gc-mode-*`, `--gc-columns-default`, `--gc-thumb-height-default`), set by `applySettingsToBody()` (`src/settings.ts`).
- The column count is a maximum. Grid `auto-fill` and masonry `columns` both derive the actual count from the pane width, `--gc-gap` and `--gc-min-tile` (120 px). There is no viewport breakpoint.
- The enhancer sets `.gc-lone` when a callout has exactly one item. CSS cannot count items reliably, because breaks and empty paragraphs sit beside them. A lone grid or masonry item sets `--gc-columns: 1` and `--gc-thumb-height: auto` on the content. A lone carousel item stays a contained slide. `tile` on a lone item selects the grid layout in every mode.
- `fit` switches `--gc-fit` to `contain` for grid tiles.
- One rule hides titles: `.gc-no-title` (generated title) or `plain`, but never with `title` or on a foldable callout. `generatedTitle()` derives the generated title from the active type and compares it as an exact string.

**The JS layer** (`src/`):

- `main.ts`: plugin entry, settings load and save, three editor commands, and one `Component` of listeners per window document. The listeners are capture-phase `click`, `keydown`, `scroll`, `scrollend`, `load` and `error`. Click must stay in the capture phase to run before Obsidian's own image handler. Scroll, load and error do not bubble.
- `insert.ts`: pure document scanner and edit planning for the commands. It scans the whole document, so code or links that enclose the selection count. Ambiguous input may only be copied, never converted.
- `enhance.ts`: ownership, `GalleryRegistry`, captions, carousel controls, openers, fold access, theme padding and cleanup.
- `lightbox.ts`: the modal viewer. Listeners live from open to close. It opens only in the main window.
- `options.ts`: pure functions. New pure logic belongs here or in `insert.ts`, free of DOM and Obsidian imports.
- `settings.ts`: settings, body state and the settings tab. `getSettingDefinitions()` feeds both the Obsidian 1.13+ renderer and the fallback in `display()`. Keep both working the same way. The body class is `gc-lightbox-enabled`, not `gc-lightbox`, because the overlay uses the latter.

**Callout type.** Typing in the field changes only a draft. "Apply callout type" validates and saves it. A missing settings key gets `gallery`. An invalid stored value becomes `null`, which turns off rendering and commands until it is corrected. Never replace `null` with the default. Switching the type never edits notes.

**Refresh.** `saveSettings()` writes first, then refreshes the registered render children and scans every open document for visible clones. Both views update without reopening notes.

**Live Preview clones rendered callout DOM (critical trap).** Classes and attributes survive the clone. Element references, listeners and later inline styles on the original do not reach it.

1. Never attach listeners to elements the enhancer builds. Delegate at the document level and check the marker and the owner attribute. Images can load or fail before the original callout reaches the document. The registry also captures those events on the original for detached images whose nearest callout belongs to that child. It removes both listeners on detach.
2. Never fix rendering with inline styles from a render child. Publish body-level state, as `applyGalleryPadState()` does for themes with asymmetric padding. It measures a hidden probe and runs again on `css-change`.

**Carousel paging must stay instant.** Chromium cancels smooth programmatic scrolling on containers with `scroll-snap-type: mandatory`. The click handler updates the current dot itself. Page maths use the slide width plus the gap, and negative offsets in right-to-left layouts.

**Keyboard access.** Only loaded, unlinked images in the main window become openers (`data-gc-focusable`), and only while the viewer is enabled. Fold controls get button semantics when Obsidian provides none. `trackFoldClick()` reads the fold state after Obsidian's delayed title handler.

**Pop-outs.** Each window document gets its own listeners and body state. Use `instanceOf()` and the element's own window, never `instanceof`.

**Cleanup contract (easy to get wrong).** `MarkdownRenderChild.onunload` fires when the DOM is detached, not when the plugin is disabled. Cleanup therefore has several paths: a render child unloads, a setting makes a callout ineligible, a window closes, or the plugin unloads. All end in `unenhanceCallout()`, and `cleanupEnhancedGalleries()` also sweeps visible clones.

- Change native attributes only through `setOwnedAttribute()` or `rememberAttribute()`, which save the original value on the element. Cleanup restores it.
- Mark new elements with `data-gc-owner`, so cleanup removes only the plugin's own DOM.
- Add each new callout class to the list in `restoreAttribute()`, and undo each new element in `unenhanceCallout()`.
- Reading view can move an image into a new block before the old callout unloads. `restoreOrphanedOpeners()` handles those images.

## Notes

- `docs/superpowers/` holds design notes, specs and plans from earlier sessions. Treat them as history.
- Keep the README's options, known limitations and privacy sections accurate when behavior changes. It also records which Obsidian versions were tested.
