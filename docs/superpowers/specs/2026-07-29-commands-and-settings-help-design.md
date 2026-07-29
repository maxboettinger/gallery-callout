# Commands + settings how-to — design

Date: 2026-07-29. Verified against current Obsidian developer docs (commands, settings style guide).

## Goal

Three small additions:

1. Command **Insert gallery** — insert gallery-callout scaffolding at the cursor.
2. Command **Turn selected images into gallery** — wrap image embeds found in the current selection into a default gallery callout.
3. A concise **How to use** section at the bottom of the settings tab.

## Constraints from official guidelines

- Command `id`/`name` must NOT include the plugin name/id — Obsidian prefixes both automatically.
- Sentence case for all UI text (command names, setting names, headings).
- Settings tab: no top-level heading; general settings at the top without a heading; section headings via `new Setting(containerEl).setName(...).setHeading()`; don't use the word "settings" in headings.
- Editor commands use `editorCallback`; conditional ones use `editorCheckCallback` (return `false` while checking to hide the command when it doesn't apply).

## Design

### New module `src/insert.ts` (pure, DOM-free — tested)

- `GALLERY_SCAFFOLD = "> [!gallery]\n> "` — minimal callout header plus one empty quoted line the user types the first embed into.
- `extractImageEmbeds(text: string): string[]` — returns image embeds in order of appearance, verbatim:
  - Wiki embeds `![[target]]` / `![[target|display]]` — kept only when the target (before any `|` or `#`) ends in an image extension (`png jpg jpeg gif bmp svg webp avif`), so note/PDF embeds are not swept into a gallery.
  - Markdown images `![alt](url)` — always kept (the `!` + `()` form is an image embed by construction).
- `buildGalleryCallout(embeds: string[]): string` — `"> [!gallery]"` followed by one `> <embed>` line per embed. No trailing newline (the command replaces the selection exactly).

### Commands (registered in `main.ts` `onload`)

- `insert-gallery` / "Insert gallery": `editorCallback`. If the cursor is mid-line (`ch > 0`), prefix a `\n` so the callout starts at a line start. `replaceRange` at the cursor, then `setCursor` to the end of the inserted `> ` line.
- `selection-to-gallery` / "Turn selected images into gallery": `editorCheckCallback`. `extractImageEmbeds(editor.getSelection())`; zero matches → `false` (command hidden). Otherwise on execute, `replaceSelection(buildGalleryCallout(embeds))`. Non-embed text in the selection is intentionally discarded (documented in README).

### Settings tab

After the existing five settings (unchanged, no heading), append:

- `new Setting(containerEl).setName("How to use").setHeading()`
- One short paragraph: gallery = callout of type `gallery` full of ordinary image embeds; optional space-separated tokens after `|` (mode `grid|masonry|carousel`, columns `2`–`6`, height `short|medium|tall`); omitted tokens fall back to the defaults above.
- A small `<pre>` example block showing a token'd callout with two embeds.

## Testing

`test/insert.test.ts` (vitest, pure functions only, per repo convention):

- `extractImageEmbeds`: wiki embeds with/without display text, extension filtering (rejects `![[note]]`, `![[doc.pdf]]`), markdown images, mixed text, order preservation, empty/no-match input.
- `buildGalleryCallout`: single + multiple embeds, exact line layout.

Command wiring and settings DOM are thin Obsidian-API glue — verified by lint/typecheck/build and manual testing, not unit tests (repo convention: only DOM-free logic is unit-tested).

## Out of scope (YAGNI)

- No token/mode arguments on the commands; the token syntax already covers per-callout options.
- No Live Preview cursor gymnastics beyond the mid-line newline guard.
- No attempt to de-quote selections already inside callouts.
