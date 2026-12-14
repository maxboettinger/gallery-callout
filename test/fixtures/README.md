# Fixture vault and live-check protocol

`vault/` holds synthetic notes and assets for [checks 4 to 14](#checks). The tables below give the inputs and expected results for each check. Copy them for each run and start every check as `not run`.

## Contents

| File | Covers |
|---|---|
| `vault/01-safety.md` | Native mixed cases, valid galleries, intentional missing files |
| `vault/02-commands.md` | Exact selection ranges and insert positions |
| `vault/02b-commands-unclosed-fence.md` | Selection inside a fence that never closes |
| `vault/03-keyboard.md` | Single and multiple images, dots, links, folds under every override |
| `vault/04-layout.md` | Metadata case and conflicts, modes, column caps, overrides, titles |
| `vault/05-type.md` | `gallery`, `photo-gallery`, `Photo-Gallery` |
| `vault/assets/` | SVGs with edge marks, `seq/` numbered images, a sample note, a PDF, one undecodable SVG |

Edge marks: red top, green right, blue bottom, orange left, black corner triangles. A missing mark means the image was cropped. Targets named `missing-*` do not exist on purpose. Links to `example.invalid` never resolve.

## Set up an isolated copy

Never open `test/fixtures/vault` itself and never use a default or personal vault. Copy it outside the repository, then add the three plugin assets from the same revision:

```bash
dest="$(mktemp -d)/gc-fixture-vault"
cp -R test/fixtures/vault "$dest"
mkdir -p "$dest/.obsidian/plugins/gallery-callout"
cp main.js manifest.json styles.css "$dest/.obsidian/plugins/gallery-callout/"
echo "$dest"
```

1. Run the block from the repository root with a `main.js` built from the revision under test.
2. In Obsidian, open that folder as a vault and enable community plugins and Gallery Callout.
3. Reload the app, then reopen the fixture note. After replacing any plugin asset, repeat this step.
4. If you use the Obsidian CLI, name this vault in every call and first confirm that the reported vault path equals `$dest`. If you cannot confirm it, check by hand.

Editing checks change notes. Copy the note again from `test/fixtures/vault` afterwards. "Unchanged" means `cmp test/fixtures/vault/<note> "$dest/<note>"` exits 0.

## Run record

Copy this block and the result tables for each round.

| Field | Value |
|---|---|
| Date | |
| Revision (commit) | |
| `main.js` SHA-256 | |
| Obsidian app and installer version | |
| Platform and device | |
| Theme and CSS snippets | |
| Wide pane content width (px) | |
| Narrow pane content width (px) | |
| Plugin settings (type, mode, columns, height, captions, lightbox) | |

Views: **RV** is Reading view. **LP** is what is visible in Live Preview, not a detached post-processor node. Editing commands run in the editor. Result values: `pass`, `fail` with a note, `open` (no evidence), `n/a` with a reason. Expected outcomes describe the approved end state. A feature that a revision does not have yet is `open`.

## Checks

### 4. Safety (01)

| Input | Expected | RV | LP |
|---|---|---|---|
| A1, A2, A3, A4 | Whole callout native. Note and PDF embeds are not wrapped or flattened. URLs with parentheses stay intact. No viewer on click. | not run | not run |
| A5 | Outer native. Inner grid gets plugin layout and viewer with its two images only. | not run | not run |
| A6 | Outer native. Inner carousel has one set of controls. After closing and reopening the note, and after switching views, the controls still work and are not duplicated. | not run | not run |
| B1 | Link is one layout item and opens its link. It has no zoom cursor. The viewer lists the two plain images. | not run | not run |
| B2, B3, B6 | Valid gallery. Captions match. Both parenthesized forms load. | not run | not run |
| B4 | Precondition: the raw `img` has `tabindex="-1"` with the plugin disabled. If Obsidian strips it, set it from the developer console and record that. After enable and disable, the value is `-1` again. | not run | not run |
| B5, C1, C3 | Native broken or unresolved content. No button role, focus stop, zoom cursor or viewer entry. | not run | not run |
| C2 | Native callout. | not run | not run |
| Ctrl, Cmd, Shift and middle click on a plain image and on B1's link | Normal Obsidian action. The viewer does not open. | not run | not run |

### 5. Commands (02, 02b)

"Offered" means the command appears in the palette. In every row except the one-click conversions and Insert gallery, the note stays unchanged.

Callout C below is `> [!gallery]` followed by one `> <embed>` line per image, verbatim and in order, with the active type.

| Case | Expected | Result |
|---|---|---|
| S1, S2 | Turn offered. The range becomes `> [!gallery]`, `> ![[wide.svg]]`, `> ![[tall.svg]]`, then one blank line and `# Heading after the images`. | not run |
| S3, S4 | `> [!gallery]`, `> ![[wide.svg]]`, blank line, `# Heading`. S3 and S4 give the same document. | not run |
| S5 | Turn offered. C with wide, tall. | not run |
| S6 | Turn offered. C with the caption and both Markdown embeds verbatim. | not run |
| M1, M3 | Only Copy as gallery. Clipboard: C with wide, tall. | not run |
| M2, M5 | Only Copy as gallery. Clipboard: C with wide. | not run |
| M4 | Only Copy as gallery. Clipboard: C with wide, tall. The linked image is absent. | not run |
| S7 | Turn offered. The price line stays above C with wide, tall. | not run |
| M6 | Only Copy as gallery. Clipboard: C with tall. The image inside the math is absent. | not run |
| M7 | Only Copy as gallery. Clipboard: C with wide. | not run |
| S8 | Turn offered. The price line stays above C with wide, tall. One blank line separates C from the list item. | not run |
| M8 | Only Copy as gallery. Clipboard: C with wide. The dollars in the other cells do not hide it. | not run |
| M9 | Only Copy as gallery. Clipboard: C with wide. The dollars in the autolinks do not hide it. | not run |
| M10 | Only Copy as gallery. Clipboard: C with wide. The dollar in the callout title does not pair with the one in the body. | not run |
| M11 | Only Copy as gallery. Clipboard: C with wide. The dollar after the tab and space closes no math. | not run |
| N1 to N17, 02b | Neither command. | not run |
| I1 | `abc`, `> [!gallery]`, `> `, blank line, `def`. Cursor after the empty quote marker. | not run |
| I2, I3, I4 | Existing text stays verbatim, the callout does not absorb it, and a blank line separates the callout from following text. | not run |
| E1 | Turn converts the last line. Insert at its end keeps the embed and adds the callout after it. | not run |
| M1 with clipboard rejected | Run `navigator.clipboard.writeText = () => Promise.reject(new Error("test"))` in the console, then the command. A failure notice appears and the note is unchanged. Reload afterwards. | not run |

CRLF input is covered by unit tests only. No fixture claims that the editor preserves CRLF.

### 6. Keyboard and viewer (03)

| Input | Expected | RV | LP |
|---|---|---|---|
| K1 | Tab reaches the image with a visible outline. Enter and Space open a named dialog with focus on Close. Tab and Shift+Tab stay on it. Escape returns focus to the image. | not run | not run |
| K2 | As K1. Focus stays in the dialog. Arrows step, image description and position update. | not run | not run |
| K3 controls | With a screen reader on, start on slide 1. The live region starts empty. Activate Next, Previous, then dot 3. Hear "Image 2 of 5", "Image 1 of 5" and "Image 3 of 5" once each, immediately. Activate dot 3 again. Hear no position. | not run | not run |
| K3 swipes | Drag past the midpoint, hold for half a second, then drag back before releasing. Hear no position when the slide snaps back. Swipe to slide 4. Hear "Image 4 of 5" once when scrolling stops. Only dot 4 has `aria-current="true"`. | not run | not run |
| K4 | Tab order follows the document. Links keep native focus and activation. | not run | not run |
| K5 | The broken image gets no focus stop. | not run | not run |
| Viewer setting off, then on | Openers and zoom cursor disappear and return once. | not run | not run |

Repeat both K3 rows without `scrollend`. In an isolated desktop fixture, disable the plugin and run this in DevTools before enabling it again. Reload the app afterwards to restore native events.

```js
delete HTMLElement.prototype.onscrollend;
delete Element.prototype.onscrollend;
window.addEventListener("scrollend", event => event.stopImmediatePropagation(), true);
```

### 7. Disable, re-enable, reload (01, 03)

With 01 B4 and 03 K3 open: disable, inspect, enable, then reload the app twice.

| Input | Expected | RV | LP |
|---|---|---|---|
| Disabled | Ordinary callouts. No plugin controls, wrappers, classes, added attributes or working listeners. No open viewer. | not run | not run |
| Re-enabled and reloaded | One set of controls and captions. One action per click or key. | not run | not run |

### 8. Mode, gap, RTL, fold, panes, mobile, theme

| Input | Expected | RV | LP |
|---|---|---|---|
| 04 L10 with 03 K3 open: change Default layout through grid, masonry, carousel, grid | Open galleries follow. Controls exist only in carousel. | not run | not run |
| 04 L14: page to the image labeled 26 (index 25) | Image and current dot agree, with the carousel gap. | not run | not run |
| 04 L14 in right-to-left | Paging reaches the same labeled images. Record how RTL was set: app setting, or `dir="rtl"` on the callout content from the console. | not run | not run |
| 03 F1 to F17 | The title or fold row stays visible. The fold toggles with Tab, Enter and Space, and a screen reader announces its state. | not run | not run |
| 04 L14 in a narrow split pane on desktop | The carousel stays inside the pane. | not run | not run |
| 04 L15 to L17 in a narrow split pane on desktop | Columns follow the pane width. Nothing overflows. | not run | not run |
| 01, 03, 04 on a phone or tablet | Layout, tap, paging and viewer work. Record the device. | not run | not run |
| 04 L10, T1 with the snippet below | Padding correction applies to hidden titles and not to `plain`. | not run | not run |

Asymmetric padding: create `$dest/.obsidian/snippets/asymmetric.css` with `.callout > .callout-content { padding: 0 16px 4px; }` and enable it in the appearance settings. Disable it after the row.

### 9. Documentation

| Input | Expected | Result |
|---|---|---|
| README and publishing guide against results 4 to 14 | Privacy, captions, install and submission status, screenshots, column maxima and overrides match observed behavior. | not run |

### 10. Callout type (05)

Set the Callout type field to `gallery`, `photo-gallery`, `gallery`, `photo-gallery`. Keep 05 open in Live Preview for the switches.

| Input | Expected | RV | LP |
|---|---|---|---|
| Active `gallery` | Y1 treated. Y2 and Y3 native. | not run | not run |
| Active `photo-gallery` | Y2 and Y3 treated (the type matches without case). Y1 has no plugin CSS, controls or viewer. | not run | not run |
| After the second switch | Only the current type has controls, without duplicates. Record whether new treatment needed a reopen. | not run | not run |
| 05 compared with the repository copy | Unchanged. | not run | not run |
| All three commands on a copy of 02 | Output uses `[!photo-gallery]`. | not run | n/a |
| Untitled Y2a and Y3a | Record the generated title text. It is hidden when active. | not run | not run |
| Field: empty, partial `[!`, invalid name, then ` [!Photo-Gallery] ` | Invalid input is rejected visibly and the last valid type stays. The last value is accepted. Value persists after reload. | not run | n/a |

### 11. Fit (04)

| Input | Expected | RV | LP |
|---|---|---|---|
| L11 and O9, wide then narrow | Grid crops by default. | not run | not run |
| O17, O18, O19, O13, O14, wide then narrow | All edge marks visible in every image. Captions sit outside the image. | not run | not run |

### 12. Column maxima (04)

| Input | Wide width, columns | Narrow width, columns | Widened again | RV | LP |
|---|---|---|---|---|---|
| L16 `grid 4` | | | | not run | not run |
| L17 `masonry 4` | | | | not run | not run |
| L15 `4`, default grid and default masonry | | | | not run | not run |

Expected: four, fewer, four. Never more than four, checked throughout the resize.

### 13. Overrides (04)

| Input | Expected | RV | LP |
|---|---|---|---|
| O1 | Full width at natural ratio, no title. | not run | not run |
| O2 | As O1 with the title visible. | not run | not run |
| O3 | One cropped tile of grid track size. | not run | not run |
| O4, O5 | Cropped tile with visible title. Both identical. | not run | not run |
| O8 | As O1. | not run | not run |
| O10, O12 | Regular tile of grid track width and effective height. | not run | not run |
| O11 | One contained slide without controls. | not run | not run |
| O16 | `tile` ignored. | not run | not run |

### 14. Combinations (03, 04)

| Input | Expected | RV | LP |
|---|---|---|---|
| T1, T2 | "Trip photos" above the images. No box or icon. Identical. | not run | not run |
| T3 | Title hidden, no box. | not run | not run |
| T4 | Authored title "Gallery" visible. | not run | not run |
| 03 F7 to F10 | Folded and expanded `plain title` and `title plain` keep title and fold control; Tab reaches it, Enter and Space toggle once. | not run | not run |
| O6, O7 against O3 | Same tile size as O3 and as O9's tracks. Whole image visible, empty space at the sides. O6 and O7 identical. | not run | not run |

### Also record

| Input | Expected | Result |
|---|---|---|
| 04 L1 to L8, T5, O15 | Metadata matches without case. Carousel wins over masonry, masonry over grid. Layout and controls agree. | not run |
| 04 L9 `square.svg` with display text `2024` | Record whether Obsidian applies it as a width and whether a caption appears. | not run |
| 03 K2 and K3 in a pop-out window | Carousel controls work. Record layout and viewer limits. No pop-out viewer is advertised. | not run |
| All fixtures on Obsidian 1.6.2 | Record failures. An untested minimum stays open. | not run |
