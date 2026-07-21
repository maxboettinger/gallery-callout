# gallery-callout — Design Spec

**Date:** 2026-07-21
**Status:** Approved
**Repo:** `~/github/gallery-callout` · Plugin id: `gallery-callout`

## Problem

Obsidian has no good way to display a set of images — mixed local attachments and remote URLs, living anywhere — as a gallery inside a note. Existing gallery plugins assume a source folder or use code-block syntax that breaks link integrity.

## Goals

- Wrap ordinary image embeds in a gallery with zero new link syntax.
- Links stay native: rename-tracking, backlinks, graph all keep working.
- Graceful degradation: without the plugin (or on publish), the note is a plain callout with stacked images.
- Layouts: grid, masonry/waterfall, carousel. Lightbox on click.
- Works in Reading view **and** Live Preview, desktop **and** mobile.
- Community-plugin quality (guidelines-compliant, BRAT-installable releases), but not submitted to the directory yet.

## Non-goals

- No folder scanning, no image indexing, no vault-wide gallery view.
- No captions from anywhere except the embed's existing alt/display text.
- No CM6 editor extension (not needed; see Architecture).
- No community-directory submission in this iteration (kept submittable).

## User-facing syntax

A standard Obsidian callout. Everything after `|` is a space-separated list of option tokens (Obsidian exposes it verbatim in `data-callout-metadata`):

```markdown
> [!gallery]                    → grid, default columns
> [!gallery|masonry]            → waterfall columns, aspect ratios preserved
> [!gallery|carousel]           → scroll-snap filmstrip with arrows + dots
> [!gallery|grid 4]             → grid, 4 columns
> [!gallery|masonry 3 tall]     → 3 columns, large thumbnails
> [!gallery] Vacation 2026      → optional title renders as gallery header
```

Option tokens (all optional, any order, unknown tokens ignored):

| Token | Values | Default |
|---|---|---|
| mode | `grid` \| `masonry` \| `carousel` | `grid` (settings-configurable) |
| columns | `2`–`6` | `3` (settings-configurable) |
| thumb height | `short` \| `tall` | medium (settings-configurable) |

Images inside are ordinary embeds: `![[local.png]]`, `![[local.png|Caption]]`, `![Caption](https://…)`. Captions come from alt/display text; shown under thumbnails (optional, per settings) and in the lightbox. Non-image content inside the callout is left untouched (rendered normally below/between images by CSS fallback).

## Architecture: CSS-first + JS enhancement

Chosen over (b) full DOM rebuild in a post-processor and (c) CM6 editor extension. Rationale: callout DOM (`.callout[data-callout="gallery"]`, `data-callout-metadata`) is identical in Reading view and Live Preview, so pure CSS layout is unbreakable in both modes; Live Preview destroys/rebuilds the callout widget on every cursor enter/leave, so JS must be minimal, idempotent, and non-load-bearing.

### Layer 1 — CSS (`styles.css`) — all layout

- Keyed on `.callout[data-callout="gallery"]`, variants via `[data-callout-metadata~="…"]` attribute matches (columns/heights enumerated: 2–6, short/tall).
- **Grid:** CSS grid, `object-fit: cover` uniform thumbs.
- **Masonry:** CSS multi-columns, natural aspect ratios.
- **Carousel:** horizontal scroll-snap strip — swipe/trackpad works with zero JS.
- Obsidian CSS variables only (theme compatibility); responsive column collapse for narrow panes/mobile; no inline styles, no injected style tags.

### Layer 2 — TypeScript

- **`main.ts`** — plugin class: loads settings, registers everything, minimal `onload`.
- **Lightbox** (`lightbox.ts`) — ONE document-level delegated click listener via `this.registerDomEvent`, registered once at load. Click on an image inside a gallery callout opens a fullscreen overlay (built with `createEl`, no innerHTML): prev/next arrows, `←`/`→`/`Esc` keys, click-outside closes, caption from alt text, "3/7" counter. Image list is collected from the clicked gallery's DOM at open time — by click time embeds are loaded, so the async-embed race is irrelevant. Overlay is removed on plugin unload.
- **Post-processor enhancement** (`enhance.ts`) — `registerMarkdownPostProcessor`; per gallery callout attaches a `MarkdownRenderChild` via `ctx.addChild()`. Idempotent via marker class (LP re-runs it constantly). Adds only what CSS cannot: carousel arrow buttons + dot indicators (driven by `scrollBy` + scroll events), and optional under-thumbnail captions read from the `alt` attribute on `span.internal-embed` (present before the `<img>` loads) / `alt` on remote `<img>`.
- **Settings tab** (`settings.ts`) — defaults: layout mode, columns, thumb height, show captions under thumbnails, enable lightbox.

### Known risk (accepted)

Community evidence — not official docs — says post-processors fire for callout widgets in Live Preview. **Implementation step 1 is an empirical spike** (log from the processor in both modes) before building the enhancement layer. Worst case if it doesn't fire in LP: arrows/dots/thumb-captions appear only in Reading view; layout and lightbox (CSS + delegated listener) are unaffected by design.

## Error handling

- Broken local embeds (Obsidian marks the span `mod-empty`): compact "missing image" chip via CSS; layout unaffected.
- Failed remote images: error styling, no layout break.
- Empty gallery callout: renders as a normal callout.
- Post-processor exceptions: caught per-callout; degrade to CSS-only rendering.

## Repo & tooling

Current official `obsidian-sample-plugin` scaffold (July 2026 state):

- `src/main.ts` entry → esbuild (0.25.x pinned) bundles to `main.js`; TypeScript ~5.8.
- ESLint 9 flat config with official `eslint-plugin-obsidianmd`.
- `manifest.json`: `id: gallery-callout`, `isDesktopOnly: false`, `minAppVersion: 1.6.0`. `versions.json` maintained via `version-bump.mjs`.
- MIT `LICENSE`, `README.md` with syntax reference + screenshots.
- **Dev loop:** build output symlinked into the maxnet_remote vault's `.obsidian/plugins/gallery-callout/` with a `.hotreload` marker; pjeby's hot-reload plugin installed in the vault; verified live via obsidian-cli (reload, error capture, screenshots).
- **Release:** GitHub Actions on tag push (tag == manifest version, no `v` prefix) → build → draft release with `main.js`, `manifest.json`, `styles.css` as individual assets. BRAT-installable; community-platform-submittable later (post-May-2026 dashboard flow).

## Testing

- Vault test note exercising: every mode × local/remote images × captions × broken links × titled/untitled × nested edge cases.
- Checked in Reading view + Live Preview, light + dark theme, `emulateMobile(true)`.
- Gate: `npm run build` (tsc typecheck + esbuild) and eslint clean.
