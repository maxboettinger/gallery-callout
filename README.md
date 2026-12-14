# Gallery Callout

[![GitHub release](https://img.shields.io/github/v/release/maxboettinger/gallery-callout?sort=semver)](https://github.com/maxboettinger/gallery-callout/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Gallery Callout is an Obsidian plugin that turns a callout of ordinary image embeds into a grid, masonry or carousel gallery with an image viewer.

> [!WARNING]
> In [0.1.0](https://github.com/maxboettinger/gallery-callout/releases/tag/0.1.0), "Turn selected images into gallery" **replaces the entire selection** when it finds an image. You lose selected text and other content outside the image embeds. Select only image embeds in this release.

This README describes the development version. The latest published release, 0.1.0, has the three layouts, the viewer and the first two commands. It lacks the selection checks described below, `plain`, `title`, `tile`, `fit`, the callout type setting, "Copy as gallery", pane-based columns and keyboard access to images and folds.

![Grid gallery in Reading view with one missing image](docs/img/grid-reading-view.png)

## Install

Gallery Callout is not listed in the Obsidian Community directory (checked 2026-12-14). Both methods below install release 0.1.0 until a newer one is published.

**With [BRAT](https://github.com/TfTHacker/obsidian42-brat):**

1. Install and enable BRAT from Community plugins.
2. In BRAT's settings, add the beta plugin `maxboettinger/gallery-callout`.
3. Enable Gallery Callout in Settings → Community plugins.

**Manually:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/maxboettinger/gallery-callout/releases/latest).
2. Put them in `<vault>/.obsidian/plugins/gallery-callout/`.
3. Reload Obsidian and enable Gallery Callout in Settings → Community plugins.

To run the development version, see [Development](#development).

## Write a gallery

```markdown
> [!gallery|masonry 4] Trip photos
> ![[photo-1.png]]
> ![[photo-2.png|A caption]]
> ![](https://example.com/photo-3.jpg)
```

The callout body may contain only images, line breaks and blank quoted lines. Local and remote images both work, and so do images inside a link. If the body contains anything else, such as text, a list, a note or PDF embed, or another callout, Obsidian renders it as a normal callout. A gallery nested in such a callout still works on its own.

### Options

Put options after the `|`, separated by spaces. Order and upper or lower case do not matter.

| Option | Effect |
|---|---|
| `grid`, `masonry`, `carousel` | Sets the layout. If you write several, carousel wins over masonry, and masonry over grid. |
| `2` to `6` | Sets the maximum number of columns in grid and masonry. |
| `short`, `medium`, `tall` | Sets the thumbnail height in grid and carousel. Masonry keeps each image's proportions. |
| `fit` | Shows whole images in grid tiles instead of cropping them. Masonry and carousel never crop. |
| `tile` | Shows a single image as one cropped grid tile, in any layout. Ignored with several images. |
| `title` | Always shows the title. |
| `plain` | Removes the box, its padding and the callout icon. Also hides the title, unless you add `title` or make the callout foldable. |

Without a layout, column or height option, the gallery uses the defaults from the [settings](#settings).

**Columns follow the pane.** The column count, from the option or the default, is a maximum. A gallery drops columns when the pane is too narrow for tiles of about 120 px and adds them back when the pane widens.

**Single images.** In grid and masonry, one image fills the callout's width at its natural proportions and ignores the column and height options. In carousel, it is one slide without controls. `tile` overrides all three. `tile fit` shows the whole image inside the tile, with empty space where the proportions differ.

### Titles and folding

Obsidian gives an untitled callout a title made from its type, such as "Gallery" or "Photo gallery". The plugin hides that generated title. A title you write stays visible, except under `plain`.

`> [!gallery|plain title] Trip photos` shows the title above the images without the box or icon.

Foldable galleries (`> [!gallery]-` and `> [!gallery]+`) always keep their title row and fold control, with every option.

### Captions

A caption comes from the embed's display text (`![[file.png|A caption]]`) or alt text (`![A caption](file.png)`). A plain filename is not used as a caption. Obsidian reads a number such as `![[file.png|300]]` or `![[file.png|300x200]]` as an image size, so it does not become a caption either.

Captions below thumbnails are off by default. The setting affects thumbnails only. The image viewer always shows an image's caption if it has one.

## Commands

In the development version, all three commands work in the editor and write the active [callout type](#callout-type). They need a single cursor or selection.

| Command | Available when | Result |
|---|---|---|
| Insert gallery | Nothing is selected | Adds an empty gallery at the cursor. Text before and after the cursor stays on its own lines outside the callout. |
| Turn selected images into gallery | The selection consists of whole lines with one eligible image each, starting at column zero. Blank lines are allowed. | Replaces the selection with a gallery. |
| Copy as gallery | The selection includes at least one complete eligible image embed alongside other content, partial lines or several images on a line | Copies a gallery to the clipboard and leaves the note unchanged. |

Both selection commands keep eligible embeds exactly as written, in order. "Copy as gallery" copies Markdown like this:

```markdown
> [!gallery]
> ![[a.png]]
> ![A caption](b.png)
```

The commands look for image embeds in the note's Markdown. They skip note and PDF embeds and try to exclude images in code, comments, `$$` math, HTML blocks, frontmatter and links. When the scanner recognizes an HTML comment, it skips past blank lines until `-->` or the end of the note. Indentation or a list marker can limit a selection to copying or make both commands unavailable.

The commands also skip image syntax inside math between single `$` signs when Reading view or Live Preview shows it as math. Reading view lets this math span lines of a paragraph, Live Preview does not. An opening `$` needs a character other than a space after it. A closing `$` needs a character other than a space before it and no digit after it, or it starts a line. An escaped `\$` is text, and so is a `$` in an email autolink or in an `http`, `https`, `ftp` or `file` autolink such as `<https://example.com/$a>`. The two views disagree on other schemes and on an email that starts with `$`, so a `$` there counts as math and the commands leave nearby images out. An email autolink that starts with a dollar, such as `<$billing@example.com>`, makes nearby images unavailable to the commands in both views, although only Live Preview reads it as math. A `$` inside a `mailto:` autolink can start math in the scanner, so "Copy as gallery" can leave out a nearby image. Math ends at a list item, at a callout title and at a table cell. A callout title is the first line of a quote whose `[!type]` marker is followed by a space, a tab or the line end, optionally after `+` or `-`. Text such as `[!note](link)` or `[!note]x` makes no title. A nonbreaking space after the marker does not count as a title separator, so an image in such a callout can be left out when the title and body contain dollars. A table ends at a row whose leading pipe differs from the header's. The images after prices such as "$5 and $10" therefore stay available.

Live Preview draws a callout like Reading view, so a table inside a callout bounds math at its cells there. The scanner cannot tell a callout from a plain quote, where Live Preview shows the table as text. It therefore keeps math across cells of a quoted table, and the commands leave such images out.

The scanner can still interpret Markdown differently from Obsidian. For example, Live Preview can show the rest of a note as source after a `$$` in the middle of a line, while the scanner treats that `$$` as text. Check the selected Markdown before converting it and the copied gallery before sharing it.

## Image viewer

![Image viewer with caption, counter and arrows](docs/img/lightbox-caption.png)

Click an image to open it at full size. The viewer steps through the gallery's loaded, unlinked images and wraps around at both ends. Close it with the × button, Escape or a click on the backdrop.

Linked images open their link. Missing and broken images keep Obsidian's own display. Clicks with a modifier key or another mouse button keep their normal action. With **Open lightbox on click** turned off, all clicks go to Obsidian.

## Carousel

![Carousel with arrows and paging dots](docs/img/carousel-controls.png)

Page with the arrows, the dots, a swipe or the trackpad. Arrows and dots jump without animation.

## Keyboard

| Where | Keys |
|---|---|
| Image | Tab to focus, Enter or Space to open the viewer |
| Viewer | ← and → to step, Tab and Shift+Tab to move between its buttons, Escape to close and return to the image |
| Carousel arrows and dots | Tab to focus, Enter or Space to activate |
| Fold control | Tab to focus, Enter or Space to toggle |

The viewer is a labeled dialog. Images, the current carousel dot and the fold state also carry accessibility labels or states.

## Settings

| Setting | Default | Effect |
|---|---|---|
| Callout type | `gallery` | The one callout type that becomes a gallery. Takes effect with **Apply**. |
| Default layout | Grid | Used without a layout option. |
| Default columns | 3 | Maximum number of columns without a column option. |
| Default thumbnail height | Medium | Used without a height option. |
| Captions under thumbnails | Off | Shows captions below thumbnails. |
| Open lightbox on click | On | Opens images in the plugin's viewer. |

Changes reach open notes in Reading view and Live Preview without reopening them.

### Callout type

Each vault has one active type. Change it if another plugin or theme already uses `[!gallery]`:

1. Enter a name such as `photo-gallery` or `[!photo-gallery]`. Letters, digits, hyphens and underscores are allowed, and the name starts with a letter or digit.
2. Select **Apply**. The plugin rejects an invalid name and keeps the current type.

From then on, only `[!photo-gallery]` callouts become galleries, and the commands write that type. Callouts of the previous type render as normal callouts. Your notes are not changed, so existing galleries need the new type if you want to keep them.

If the plugin loads an invalid saved type, callouts stay native and all three commands are unavailable. Enter a valid type in settings and select **Apply** to enable galleries and commands again.

![Masonry gallery with two columns](docs/img/masonry-reading-view.png)

## Without the plugin

Galleries are ordinary callouts with ordinary embeds. If you disable or uninstall the plugin, they render as normal callouts with the images inside.

## Known limitations

- **Pop-out windows.** Layouts and carousel controls work there, but the plugin's viewer opens only in the main window. In a pop-out, a click on an image goes to Obsidian.
- **Linked images on older Obsidian versions.** Obsidian 1.6.2 renders a Markdown linked image, `[![alt](image.png)](https://example.com)`, as an empty link followed by a separate image. A gallery that contains one stays a normal callout there. It works on 1.15.1.
- **Generated title.** A title you write yourself that matches the generated one, such as `> [!gallery] Gallery`, is hidden too. Add `title` to show it.
- **Other plugins.** Plugins that change how image embeds render can keep a callout from becoming a gallery.
- **Test coverage.** The development version was tested on desktop Linux with Obsidian 1.6.2 and 1.15.1. The declared minimum, 1.6.0, has not been tested. The plugin is not limited to desktop, but mobile was tested only with touch emulation, not on a phone or tablet. Screen reader speech has not been tested.

## Privacy

- **Network.** The plugin has no telemetry and contacts no service of its own. Remote images that you embed load from their own host, both in the note and when you open them in the viewer. That host can see the request.
- **Notes.** Only "Insert gallery" and "Turn selected images into gallery" change a note, and only when you run them.
- **Clipboard.** "Copy as gallery" writes to the clipboard. The plugin never reads it.
- **Storage.** Settings are stored in `data.json` in the plugin's folder.

## Development

Start with a checked-out revision that includes the changes described here. A fresh clone of the default branch may lack the selection checks. Run these commands from the repository root.

```bash
npm ci
npm run dev     # rebuilds main.js on change
```

Copy `main.js`, `manifest.json` and `styles.css` from that checkout into `<vault>/.obsidian/plugins/gallery-callout/` in a development vault. Enable Gallery Callout there. After a rebuild, copy the files again and reload the plugin.

- `npm run build` checks types and creates the production bundle.
- `npm test` runs the unit and stylesheet tests.
- `npm run lint` runs ESLint on `src/` with [`eslint-plugin-obsidianmd`](https://github.com/obsidianmd/eslint-plugin).

The layouts live in `styles.css`. The TypeScript code decides which callouts are galleries and adds controls, captions and keyboard access. [CLAUDE.md](CLAUDE.md) describes the architecture, [the fixture guide](test/fixtures/README.md) the manual checks and [the publishing guide](docs/publishing.md) the release steps. Issues and pull requests are welcome.

## License

[MIT](LICENSE)
