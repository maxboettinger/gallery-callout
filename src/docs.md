# Noridoc: src

Path: @/src

### Overview

- TypeScript source of the plugin, bundled by esbuild into `main.js` at the repo root.
- `options.ts` and `insert.ts` are pure and free of DOM and Obsidian imports. `main.ts`, `enhance.ts`, `settings.ts` and `lightbox.ts` use the DOM or the Obsidian API.
- The layouts live in `@/styles.css`. This folder decides ownership, publishes state as classes, attributes and variables, and adds interaction.

### How it fits into the larger codebase

- `enhance.ts` sets `.gc-gallery` on callouts of the active type with an image-only body. The stylesheet and all delegated handlers depend on that marker.
- `@/test/options.test.ts` and `@/test/insert.test.ts` test the pure modules. `@/test/styles.test.ts` tests the stylesheet and reads class names from `enhance.ts`. DOM behavior is checked in Obsidian with `@/test/fixtures`.
- `manifest.json` declares `minAppVersion`. Newer APIs need a guard, such as `requireApiVersion` in `settings.ts`.

### Core Implementation

- **`main.ts`** loads settings, registers the post-processor and the commands `insert-gallery`, `selection-to-gallery` and `copy-as-gallery`. `openDocument` gives each window its own body state and capture-phase listeners, also for pop-outs that were open before the plugin loaded. `onActivation` handles clicks and the Enter and Space keys for carousel controls, folds and the lightbox. `saveSettings` queues writes and refreshes open galleries after each successful one.
- **`enhance.ts`** holds the rendering logic.
  - `ownedItems` returns a callout's layout items, or null when the body is not image-only.
  - `syncCalloutState` applies or removes all treatment for one callout: marker, `.gc-lone`, `.gc-no-title`, captions, openers, fold access and carousel controls. It can run repeatedly.
  - `GalleryRegistry` tracks render children, including inactive callouts, and refreshes visible clones that have no render child.
  - `handleCarouselControlClick` and `updateCarouselDots` are the delegated paging handlers.
  - `applyGalleryPadState` measures theme padding with a hidden probe and publishes corrections on `body`.
- **`options.ts`** parses tokens, validates the callout type, classifies callout content, derives captions and calculates theme padding, paging and focus order.
- **`insert.ts`** scans the whole document for image embeds, classifies a selection as `images`, `mixed` or `none`, and plans the edits. `images` may be converted. `mixed` may only be copied.
- **`settings.ts`** defines the settings, the body state and the settings tab. One list of definitions feeds the Obsidian 1.13+ renderer and the fallback for older versions.
- **`lightbox.ts`** is the modal viewer. Each open creates the overlay and its listeners, and each close removes them and returns focus to the opener.

### Things to Know

- **Live Preview shows clones.** Classes and attributes survive, listeners and element references do not. Build controls without listeners and delegate at the document level.
- **Ownership is per callout.** Work on the nearest callout and its direct children, so a nested gallery keeps its own controls and cleanup.
- **Cleanup restores, it does not guess.** `rememberAttribute` stores original attribute values on the element, where clones carry them too. `data-gc-owner` marks elements of the current plugin load. Each addition needs its reversal in `unenhanceCallout`, or in `restoreAttribute` for callout classes.
- **A null callout type means off.** It comes from an invalid stored value and disables rendering and commands. Only a missing key gets the default.
- **The callout type needs Apply.** The text field changes a draft. `applyCalloutType` validates and saves it.
- **Images change late.** Each render child captures image load and error events for its own detached callout until the registry releases it. The document handles connected images, including Live Preview clones. Both paths use `syncImage`. Only loaded, unlinked images in the main window become lightbox openers.
- **Paging is instant.** Chromium cancels smooth programmatic scrolling on mandatory scroll-snap containers. Offsets include the gap and are negative in right-to-left layouts.
- **`MODE_PRECEDENCE` must match the layout selectors** in `@/styles.css`, or controls and layout disagree.

Created and maintained by Nori.
