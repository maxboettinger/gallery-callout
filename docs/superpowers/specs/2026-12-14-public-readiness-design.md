# Public readiness behavior specification

**Planning only.** The [research audit](../../research/public-readiness.md) describes the source at `fe9c918`. Wait for explicit approval of the [implementation plan](../plans/2026-12-14-public-readiness.md) before any implementation, including fixtures, tests and CI. The seven decisions define behavior. They grant no permission to implement or ship. No live checks have run for this proposal.

## The seven decisions

1. A vault has one active callout type, initially `gallery`. Only that type gets plugin styling, controls, the lightbox and generated callouts. Switching types leaves notes untouched and removes treatment from the old type.
2. An image-only selection converts in one click. For mixed selections, "Copy as gallery" copies image embeds in order without editing the note.
3. The first directory release includes the safety, fold, link, keyboard and packaging fixes, opt-in full-image fit, pane-aware columns and per-gallery overrides. Crop stays the default where images crop today.
4. An explicit grid or masonry count caps the columns. With enough images, a narrower pane reduces the count and widening restores it.
5. Each override controls one aspect, in any order. `title` forces the title visible. `tile` crops one image to fill a tile. `fit` shows the whole image within it. Without overrides, retain existing behavior. Native fold controls remain accessible by keyboard and screen reader in every combination.
6. `[!gallery|plain title] Trip photos` shows "Trip photos" above the images without the box or icon. Reversing the tokens gives the same result.
7. `[!gallery|tile fit]` and `[!gallery|fit tile]` show the entire lone image in a grid-sized tile. Space remains when the proportions differ.

## Proposed rules for approval

The command name "Copy as gallery" is settled. Its clipboard format, the rules below, token spellings, setting names and sizing threshold are proposals. Retain existing settings keys and syntax. Add no aliases, migration or broad feature flags.

### Editor

Convert only complete image lines, one embed per nonblank line. Allow blank separators and CRLF. Count a final selected newline as part of the preceding line. Keep the next heading or prose outside the quote. Insert at a cursor must preserve both halves of the line.

Read the surrounding document to exclude code, links, incomplete embeds and ambiguous syntax. If a selection contains complete eligible embeds but also prose, partial lines or other content, offer only "Copy as gallery". Copy a full active-type callout with verbatim embeds in order. With no eligible embeds offer neither selection command. Clipboard failure leaves the note untouched.

### Rendering and interaction

Accept an image-only body with whitespace and breaks. Leave prose, nested callouts, note and PDF embeds native. Evaluate each inner callout independently. Linked images keep the entire link as one layout item. Broken images keep their native error content. Neither gets a button role, extra focus stop, zoom cursor or viewer entry. Modified and non-primary clicks keep their normal action.

Only a loaded, unlinked image in an eligible gallery can open the enabled viewer. Click, Enter and Space use the same list. The named modal takes and traps focus, describes the image, closes on Escape and returns focus to the opener when available. Carousel dots identify the current page.

Use `gallery` for installations without a type setting. Reject invalid edits and retain the last valid type. An invalid stored value with no valid predecessor disables treatment and generation until corrected. Check activation separately in Reading view and Live Preview. Document any need to reopen for new rendering. Old-type styling and handlers must stop on switch.

### Layout and titles

- Resolve explicit mode, columns and height before defaults. Preserve mode precedence of carousel over masonry over grid. Propose the same pane-width cap for default and explicit counts, with a provisional 120 px minimum tile width limited to the available space.
- Keep a lone grid or masonry image full width at its natural ratio. A lone carousel image keeps its existing contained slide without controls. With `tile` in any mode, use one normal grid track and the effective thumbnail height. Crop unless `fit` is present.
- With several images, ignore `tile`. Grid crops by default and `fit` contains every image. Masonry retains natural proportions and carousel retains containment. Keep captions outside the image area.
- Show the authored or generated title with `title`. On nonfoldable callouts without `title`, retain automatic title hiding and let `plain` hide even an authored title. On foldable callouts always preserve the visible title row, fold control and accessible name, even under `plain`. Remove the box and callout icon under `plain`, keeping the fold indicator.

## Scope and release

Only explicit editing commands change notes. Disclose settings storage, clipboard writes and embedded remote image loads, including in the viewer. Keep telemetry out. Replace screenshots with cleared samples and redact personal details at the repository tip before shipping. Leave history and tag `1.0.0` intact.

Defer media indexing, a vault-wide view, full pop-out support, context menus and viewer gestures. Test right-to-left paging before considering a separate layout. The maintainer decides the release version and minimum app version at gate R2. External actions require separate authorization.

## Acceptance criteria

Use the audit's numbering. Record the platform, view, app version and result for each applicable check. Missing evidence stays open.

1. Clean install, lint, tests and production build pass. CI checks precede draft creation. Run the authorized directory preview before tagging when available.
2. The approved version matches the package, lockfile, manifest, versions map key and tag on the verified source commit.
3. The draft has exactly `main.js`, `manifest.json` and `styles.css`. The bundle hash matches a clean build of that commit.
4. Mixed outer callouts stay native. Inner galleries qualify independently. Linked and broken images keep native actions. Parenthesized URLs stay intact. Outer cleanup leaves inner controls intact.
5. Test complete lines, mixed and partial selections, enclosing code and links, clipboard order and failure, insert suffixes and a final selected newline before a heading.
6. Verify keyboard opening, modal focus containment, Escape, focus return and current dot announcements.
7. Disable, re-enable and reload without stale DOM, attributes, controls or listeners.
8. Check open-note default changes, carousel gap and RTL, folded `plain`, narrow panes, mobile and an asymmetric-padding theme. Verify fold access under every override.
9. Check privacy, captions, install and submission status, screenshots, maxima and overrides against observed behavior.
10. Switch to `photo-gallery`. The inactive `gallery` gets no plugin treatment. Commands use the active type. No notes change on switch.
11. Compare crop and fit with varied proportions in narrow and wide panes. Fit leaves every image uncropped.
12. With enough images, `[!gallery|4]` in grid and its masonry equivalent show four columns, fewer, then four again. Record both widths and check the cap throughout.
13. Compare an unchanged lone photo with `title`, `tile` and `tile title` separately. The combination shows a cropped tile and visible title.
14. Test both orders of each pair. With `plain title`, check the title, absent box and icon, Tab access and Enter and Space toggling on the folded form. With `tile fit`, compare grid dimensions and empty space against the same cropped `tile` image.

Also record uppercase metadata, numeric width versus caption, pop-out behavior, generated titles for custom types and compatibility with Obsidian 1.6.0.
