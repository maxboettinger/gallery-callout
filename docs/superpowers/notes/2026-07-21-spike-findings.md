# Task 2 spike findings — callout DOM + post-processor behavior

**Date:** 2026-07-21
**Method:** Temporary `registerMarkdownPostProcessor` logging block added to `src/main.ts` (per the task brief), built with `npm run build`, exercised against `/Users/max/Documents/maxnet_remote/gallery-callout-test.md` via the `obsidian-cli` skill (plugin reload, `eval`, `dev:console`, `dev:cdp` for real key events, `dev:screenshot`). Spike code has been reverted (`git checkout -- src/main.ts`); the vault test note is kept for later tasks.

Test note body used:

```markdown
# gallery-callout test

> [!gallery]
> ![](https://picsum.photos/id/1015/600/400)
> ![[Bildschirmfoto 2026-07-07 um 09.26.01.png]]
> ![[Bildschirmfoto 2026-07-07 um 09.27.23.png|A real caption]]
> ![[does-not-exist.png]]

> [!gallery|masonry 3 tall]
> ![[Bildschirmfoto 2026-07-07 um 09.26.01.png]]
> ![[Bildschirmfoto 2026-07-07 um 09.27.23.png]]
```

(Both screenshot files from the brief's example resolved directly in this vault, at `90 - ⚙️ Utils/92 - 🖼️ Media/`.)

---

## Q1: Does the post-processor fire in Reading view? In Live Preview? On every cursor exit?

**Fires in both modes — but not on every cursor exit, only when content actually changes.**

- **Fresh file open (mode `source`/`source:false`, i.e. Live Preview):** fired immediately, one log per gallery callout (2 logs for the 2 galleries in the test note). Verbatim:

  ```
  [gc-spike] {"sourcePath":"gallery-callout-test.md","elIsCallout":"false","connected":"false","html":"<div data-callout-metadata=\"\" data-callout-fold=\"\"…embed\">does-not-exist.png</span></p>\n</div></div>"}
  [gc-spike] {"sourcePath":"gallery-callout-test.md","elIsCallout":"false","connected":"false","html":"<div data-callout-metadata=\"masonry 3 tall\" data-c…026-07-07 um 09.27.23.png</span></p>\n</div></div>"}
  ```

- **Reading view:** switching the same leaf to `mode:"preview"` did not print a new console log, but direct inspection of Obsidian's internal `MarkdownPreviewRenderer` (`view.previewMode.renderer`) showed both `.sections[]` entries fully rendered with the identical callout HTML (`section.rendered === true`, `section.el.innerHTML` containing the same `.callout[data-callout="gallery"]` markup), while `section.el.isConnected === false` until the section is flushed to the visible DOM. This means Reading View's block also goes through the same rendering/post-processing — most likely Obsidian **shares/caches the rendered block output between Live Preview and Reading View** for the same source block, rather than running the post-processor a second, independent time per mode. (A literal second `dev:console` capture of a Reading-View-only firing could not be forced in this CLI/CDP harness — Reading View's final DOM insertion is gated by an `IntersectionObserver`-style "queued" flush that didn't complete without a truly OS-focused window/paint loop. This is a tooling limitation, not a plugin concern.)
- **Cursor enter/exit without editing:** does **NOT** refire the post-processor and does **NOT** rebuild the widget. Verified by tagging the live `.callout` DOM node with `data-gc-test-marker="survive-me-123"`, then driving real `ArrowDown`/`ArrowUp` key events (via CDP `Input.dispatchKeyEvent`, not the `Editor.setCursor` API, which does not reveal/collapse the widget at all) to move the cursor into the callout (confirmed: `.cm-line` count went 4→9, `.cm-embed-block` count 2→1, i.e. the widget did expand to raw editable lines) and back out (`.cm-line` 9→4, `.cm-embed-block` 1→2, i.e. it re-collapsed). The custom marker attribute **survived** the round trip — same DOM node reused, no re-render, no post-processor call.
- **Cursor exit after an actual edit:** DOES refire. Using `editor.replaceRange(' ', {line:6, ch:44})` to insert a character inside the first callout, then moving the cursor back out, produced a fresh `[gc-spike]` log and the custom marker attribute was gone (`null`) — a genuinely new DOM node had replaced the old one.

**Correction made to the plan:** the Global Constraints bullet claiming "Live Preview destroys/rebuilds the callout widget on every cursor enter/leave" was false and has been corrected in `docs/superpowers/plans/2026-07-21-gallery-callout.md` (see "Plan edits" below). Task 7's verification step, which asked to test idempotency via cursor-only movement, was also corrected to test via an actual content edit instead, since cursor movement alone doesn't exercise that code path.

## Q2: Is `el` the callout itself or an ancestor chunk, per mode?

Neither, precisely — in every firing observed, `el` was **not** the callout element (`elIsCallout: false`) and was **not connected to the document** at post-processing time (`connected: false`). The post-processor runs on an off-DOM fragment before it's inserted as either a CM6 Live Preview widget or a Reading View preview section. `found[0]` (the actual `.callout[data-callout="gallery"]` element) is a descendant of that detached fragment, reachable via `querySelectorAll`.

## Q3: Are consecutive image embeds inside one `<p>` (with `<br>`) or separate `<p>`s?

**One `<p>` per callout's `.callout-content`, embeds separated by `<br>`.** Confirmed for both galleries in the test note (4 embeds in the first, 2 in the second — each set entirely inside a single `<p dir="auto">`). This held for every combination tested (remote image + internal embeds + broken embed all in one `<p>`). No case producing separate `<p>`s per embed was observed. Task 5's `display: contents` normalization on `.callout-content > p` is confirmed correct and needed no change.

## Q4: Exact classes/attrs of an internal embed before/after `<img>` loads, and of a broken embed

- **Before the `<img>` loads** (captured mid-edit, transient state): the embed is a `<span>` with no nested `<img>` yet, text content is the literal filename:
  ```html
  <span alt="Bildschirmfoto 2026-07-07 um 09.26.01.png" src="Bildschirmfoto 2026-07-07 um 09.26.01.png" class="internal-embed">Bildschirmfoto 2026-07-07 um 09.26.01.png</span>
  ```
- **After the `<img>` loads** (steady state, the common case):
  ```html
  <span alt="Bildschirmfoto 2026-07-07 um 09.26.01.png" src="Bildschirmfoto 2026-07-07 um 09.26.01.png" class="internal-embed media-embed image-embed is-loaded">
    <img alt="Bildschirmfoto 2026-07-07 um 09.26.01.png" src="app://<token>/Users/max/Documents/maxnet_remote/90%20-%20…/Bildschirmfoto%202026-07-07%20um%2009.26.01.png?1783409166007">
  </span>
  ```
  Class list: `internal-embed media-embed image-embed is-loaded` (not just `image-embed` — also carries `media-embed`). Both the span and its inner `<img>` carry the same `alt`.
- **Broken embed** (`![[does-not-exist.png]]`):
  ```html
  <span alt="does-not-exist.png" src="does-not-exist.png" class="internal-embed is-loaded file-embed mod-empty-attachment">"does-not-exist.png" could not be found.</span>
  ```
  **Important correction:** the class is **`mod-empty-attachment`**, not bare `mod-empty` as the architecture assumed. It also carries `file-embed` (not `image-embed`) and, notably, still carries `is-loaded`. No nested `<img>`.

**Correction made to the plan:** Task 5's broken-embed CSS selector `.internal-embed.mod-empty` has been changed to `.internal-embed.mod-empty-attachment` in `docs/superpowers/plans/2026-07-21-gallery-callout.md`.

## Q5: How does a remote `![](url)` render, and what `alt` does it carry?

Bare `<img>` directly inside the `<p>` (no wrapping span):
```html
<img src="https://picsum.photos/id/1015/600/400" referrerpolicy="no-referrer">
```
With an empty markdown alt (`![]()`), the rendered `<img>` carries **no `alt` attribute at all** (`getAttribute('alt')` → `null`), not even `alt=""`. (Not tested: behavior with non-empty alt text on a remote image — not needed by `deriveCaption`/`galleryItems`, which already handle `alt === null` via optional chaining.)

## Q6: What does `data-callout-metadata` contain for `[!gallery|masonry 3 tall]`?

Exactly the raw string after the pipe, verbatim, space-separated, no reordering/normalization:
```html
<div data-callout-metadata="masonry 3 tall" data-callout-fold="" data-callout="gallery" class="callout node-insert-event">
```
This matches `parseGalleryMeta`'s expected input shape exactly (Task 3).

## Q7: What is the auto-generated `.callout-title-inner` text for an untitled `> [!gallery]`?

Confirmed: **`"Gallery"`** (capitalized, exact match). Verified in both the DOM (`<div class="callout-title-inner">Gallery</div>`) and visually via screenshot in Reading View. Same auto-title applies to the `masonry 3 tall` variant (metadata tokens don't affect the auto-title).

---

## Plan edits made

Per the brief's instruction to correct contradicted assumptions in `docs/superpowers/plans/2026-07-21-gallery-callout.md`:

1. **Global Constraints** — replaced the false claim "Live Preview destroys/rebuilds the callout widget on every cursor enter/leave" with the corrected behavior (rebuilds only on actual content edits; same DOM persists across cursor-only movement), citing this findings doc.
2. **Task 5, "Broken local embeds" CSS** — changed selector `.internal-embed.mod-empty` → `.internal-embed.mod-empty-attachment` (with a comment noting why), since the real class differs from the assumed one.
3. **Task 7, Step 4 verification instructions** — changed the idempotency check from "move the cursor into and out of the callout" (which the spike showed does *not* trigger a rebuild) to "edit a line inside the callout" (which does).

**Left unchanged (assumption confirmed):** Task 5's note that consecutive embeds render inside `<p>` wrappers, and the `display: contents` normalization built on that — Q3 confirmed this is exactly what happens (always one `<p>` per callout body in every case tested).

## Notes on tooling

- `Editor.setCursor()` (the Obsidian Editor API) does **not** reveal/collapse Live Preview widgets even when it reports the correct cursor position and the CM6 content element has DOM focus — real `keydown`/`keyup` events (via CDP `Input.dispatchKeyEvent`) are needed to exercise the actual cursor-driven decoration logic.
- A background/non-revealed workspace leaf can report `mode: "preview"` via `view.getState()` while its Reading View DOM never actually finishes rendering (stuck in a "queued" state) until the leaf is explicitly revealed/focused (`app.workspace.setActiveLeaf(leaf, {focus: true})` + `app.workspace.revealLeaf(leaf)`) and the app window is truly OS-focused. Relevant for anyone driving Obsidian via this CLI/CDP harness for Reading-View-specific checks.
