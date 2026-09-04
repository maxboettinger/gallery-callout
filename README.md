# Gallery Callout

[![GitHub release](https://img.shields.io/github/v/release/maxboettinger/gallery-callout?sort=semver)](https://github.com/maxboettinger/gallery-callout/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Turn a callout of ordinary image embeds into a **grid**, **masonry**, or **carousel** gallery with a click-to-zoom lightbox — no special syntax beyond a normal `> [!gallery]` callout full of `![[...]]` and `![](...)` embeds.

![Grid gallery in Reading view, with a broken embed rendered as a compact chip](docs/img/grid-reading-view.png)

## What it does

Write a callout whose type is `gallery` and fill it with image embeds — local (`![[file.png]]`) or remote (`![](https://...)`) — exactly as you already would. Gallery Callout lays those embeds out as a responsive image grid, a Pinterest-style masonry column, or a swipeable/scrollable carousel, and adds a lightbox so any thumbnail opens full-size with keyboard and click navigation. No change to how you write embeds, no extra front matter, no attachments folder conventions to follow.

## Install

Not yet on the community plugin list (submission pending). Until then:

**Via [BRAT](https://github.com/TfTHacker/obsidian42-brat)** (recommended — auto-updates):

1. Install **BRAT** from Community Plugins if you don't already have it.
2. In BRAT's settings, **Add Beta Plugin** → enter `maxboettinger/gallery-callout`.
3. Enable **Gallery Callout** in Settings → Community plugins.

**Manually:**

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/maxboettinger/gallery-callout/releases/latest).
2. Put them in `<vault>/.obsidian/plugins/gallery-callout/`.
3. Reload Obsidian and enable **Gallery Callout** in Settings → Community plugins.

## Syntax

```markdown
> [!gallery|<tokens>]
> ![[photo-1.png]]
> ![[photo-2.png|A caption for this one]]
> ![](https://example.com/photo-3.jpg)
```

`<tokens>` is an optional, space-separated, order-independent list after the `|`. Omit it entirely for `> [!gallery]` with all defaults.

| Token | Values | Effect |
|---|---|---|
| mode | `grid` \| `masonry` \| `carousel` | Layout. Falls back to the plugin's **default layout** setting when omitted. |
| columns | `2`–`6` | Column count for grid/masonry. Falls back to the **default columns** setting when omitted. Has no effect on carousel. |
| height | `short` \| `medium` \| `tall` | Thumbnail row height for grid and carousel. Falls back to the **default thumbnail height** setting when omitted. Masonry sizes items by their own aspect ratio at 100% column width, so this token has no visible effect in masonry mode. |
| chrome | `plain` | Strips the callout box entirely — no title bar, background, border, shadow, or padding — so only the images show, edge to edge with rounded corners. Composes with any of the tokens above. |

A gallery with a **single image** ignores the columns and height tokens in grid and masonry mode: the image fills the callout's full width at its natural aspect ratio, like a plain embed. Carousel mode already shows a lone image full-width (with its controls hidden).

Examples:

```markdown
> [!gallery|masonry]
> ![[a.png]]
> ![[b.png]]

> [!gallery|grid 4 short]
> ![[a.png]]
> ![[b.png]]
> ![[c.png]]

> [!gallery|carousel]
> ![[a.png]]
> ![[b.png]]

> [!gallery|plain]
> ![[hero.png]]

> [!gallery] Trip photos
> ![[a.png]]
> ![[b.png]]
```

An untitled `> [!gallery]` callout normally renders with an auto-generated **"Gallery"** title from Obsidian's own callout system; this plugin hides that specific auto-title (see [Known limitations](#known-limitations)). Give the callout an explicit title (`> [!gallery] Trip photos`) and it's shown as normal.

## Commands

Two commands in the command palette (both work in the editor):

- **Insert gallery** — inserts an empty `> [!gallery]` scaffold at the cursor (breaking the line first if the cursor is mid-line) and leaves the cursor on the first embed line, ready to type `![[`.
- **Turn selected images into gallery** — wraps the image embeds found in the current selection into a default gallery callout, one per line, keeping each embed (and its `|caption`) verbatim. Only image embeds are taken: `![[...]]` wiki embeds with an image extension and `![](...)` markdown images; note/PDF embeds and any other selected text are dropped. The command only appears when the selection actually contains at least one image embed.

## Captions

A thumbnail's caption comes from the embed's alt/display text — `![[file.png|A caption for this one]]` or a remote image's alt text. If you don't give an embed a display-text caption, Obsidian auto-fills the alt with the filename; Gallery Callout detects and suppresses that echo so bare embeds don't show their own filename as a fake caption. Captions are hidden under thumbnails by default — turn on **Captions under thumbnails** in settings to show them. That setting only affects thumbnails: the lightbox always shows an image's caption (when it has one) regardless of this setting. Broken/unresolved local embeds render as a compact "could not be found" chip instead of a caption or image.

## Lightbox

Click any thumbnail to open it full-size:

![Lightbox open on an image, showing its caption, the image counter, and prev/next arrows](docs/img/lightbox-caption.png)

- Thumbnails show a **zoom-in cursor** (and a subtle hover highlight on devices with a pointer) while the lightbox is enabled, so it's visible that they're clickable.
- **Click** a thumbnail to open, **click the backdrop** or the **×** to close, **Esc** also closes.
- **←/→** or the on-screen arrows step through the gallery's images, wrapping around at both ends.
- A **counter** (`2 / 5`) is shown for multi-image galleries; single-image galleries hide the counter and arrows.
- Each image's caption (when captions are enabled) follows it into the lightbox.
- Turn the lightbox off entirely with the **Open lightbox on click** setting — clicking then falls through to Obsidian's normal image behavior.

## Carousel

`carousel` mode renders a horizontally-scrollable strip with prev/next buttons and paging dots, in addition to native touch/trackpad swipe:

![Carousel gallery with prev/next arrows and paging dots, grid and masonry sections below](docs/img/carousel-controls.png)

## Settings

| Setting | Default | Applies |
|---|---|---|
| Default layout | Grid | Used by any `> [!gallery]` callout that doesn't specify a mode token. |
| Default columns | 3 | Used by grid/masonry callouts that don't specify a columns token. |
| Default thumbnail height | Medium | Used by grid/carousel callouts that don't specify a height token. |
| Captions under thumbnails | Off | Applies live — no reload needed. |
| Open lightbox on click | On | Applies live — no reload needed. |

The settings tab ends with a short **How to use** section — the token syntax and an example, so you don't need this README open while writing.

Masonry, another layout example, for comparison:

![Masonry gallery, two columns, tall thumbnails](docs/img/masonry-reading-view.png)

## How it works

Gallery Callout is intentionally CSS-first. The layout — grid columns, masonry columns, carousel scroll-snap — is driven entirely by `data-callout="gallery"` and `data-callout-metadata="<tokens>"` attributes that Obsidian's own callout renderer already puts on the DOM, matched by plain CSS selectors and a handful of `--gc-*` custom properties for the configurable bits (columns, thumbnail height). A thin JavaScript layer only adds what CSS can't: a delegated, capture-phase click handler for the lightbox (registered once on `document`, so it works no matter how many galleries are on the page and runs early enough to pre-empt Obsidian's own mobile image viewer), a small `MarkdownPostProcessor` that builds the carousel's prev/next buttons and paging dots and wraps captioned embeds for styling, and a one-time theme probe that keeps galleries evenly padded: themes that pad the callout *title bar* rather than the callout box (e.g. Primary's card design) lose their headroom when the auto-title is hidden, and some also give the content less bottom padding than side padding — subtle under text, cramped next to hard-edged images. The plugin measures the theme's content padding once (re-measured on theme/snippet changes) and publishes top/bottom corrections as body-level state for the stylesheet to consume.

Because the layout is CSS-first, **a `> [!gallery]` callout degrades gracefully with the plugin disabled or uninstalled** — it's still valid Obsidian callout syntax, so it renders as a normal callout box containing your embeds, one per line, just without the grid/masonry/carousel layout or the lightbox.

Works in **Reading view**, **Live Preview**, and **on mobile** (`isDesktopOnly: false`).

## Known limitations

- **"Gallery" auto-title heuristic.** Obsidian auto-fills the title of an untitled `> [!gallery]` callout with the capitalized callout type, i.e. exactly `"Gallery"`. This plugin hides that title using a simple exact-string match (`callout-title-inner` text === `"Gallery"`) rather than tracking whether you actually typed a title. In the extremely unlikely case you deliberately title a gallery exactly `Gallery`, it will also be hidden.
- **Masonry ignores the height token.** `short`/`medium`/`tall` only affects grid and carousel thumbnail rows; masonry always sizes each item by its own aspect ratio at 100% column width.
- Only tested against Obsidian's built-in image embed rendering; other community plugins that alter embed markup may not be recognized as gallery items.
- **Pop-out windows aren't fully supported yet.** Default-mode layout (the plugin's Default layout setting, applied via a `body` class) and the lightbox only work in the main window. Galleries with an explicit mode token (e.g. `> [!gallery|grid]`) render their layout correctly in a pop-out, and carousel prev/next buttons and paging dots work there too.
- **Carousel paging is instant, not animated.** The browser engine cancels smooth programmatic scrolling on scroll-snap carousels, so the prev/next buttons and dots jump directly to the target image. Touch/trackpad swiping still animates natively.

## Development

The repo root is itself the plugin folder — clone it straight into a (dev) vault:

```bash
cd <vault>/.obsidian/plugins/
git clone https://github.com/maxboettinger/gallery-callout.git
cd gallery-callout
npm install
npm run dev     # esbuild watch mode
```

Reload the plugin in Obsidian after a rebuild to pick up changes. Other scripts:

- `npm run build` — typecheck + production bundle
- `npm test` — unit tests (vitest) for the pure token/caption/insert logic
- `npm run lint` — eslint with [`eslint-plugin-obsidianmd`](https://github.com/obsidianmd/eslint-plugin-obsidianmd)

The plugin is deliberately CSS-first (see [How it works](#how-it-works)); layout changes usually belong in `styles.css`, not TypeScript. Issues and pull requests welcome.

## Privacy

No network calls except images you've embedded yourself (local or remote, exactly as they'd load without this plugin). No telemetry, no analytics, no external requests of any kind. The plugin reads and writes only its own settings file (`data.json` in the plugin's folder).

## License

[MIT](LICENSE)
