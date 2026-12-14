# Public readiness implementation plan

**Planning only. Stop before Task 1 until the maintainer explicitly approves this plan.** Approval must cover the proposed behavior in the [specification](../specs/2026-12-14-public-readiness-design.md). The seven decisions in that document settle outcomes only. The [research audit](../../research/public-readiness.md) records the evidence at `fe9c918` and the 14 checks. Resolve disagreements before implementation.

> After approval, use superpowers:executing-plans or, if delegated, superpowers:subagent-driven-development. Track each task and its checkboxes. Keep the work local to the authorized worktrees and disposable fixture environment. No live vault, push, merge, scan, tag, publication or submission follows from plan approval.

## Goal and architecture

Prepare Gallery Callout for its first directory release. Keep layout in `styles.css`, pure rules in `src/options.ts` and `src/insert.ts`, and DOM ownership in `src/enhance.ts`. Use one `.callout.gc-gallery` marker for CSS and delegated handling. Preserve existing settings, command IDs, native fallback and instant carousel paging. Use the existing TypeScript, Vitest, ESLint, esbuild and Obsidian stack without new dependencies.

## Global constraints

The [seven decisions](../specs/2026-12-14-public-readiness-design.md#the-seven-decisions) apply to every task. Keep the current mobile support claim and the declared 1.6.0 minimum under test. Changing either requires the maintainer's decision. Never rewrite a note during rendering, a settings change or a clipboard operation. Preserve ordinary embeds when the plugin is disabled.

## Review focus

| Input to check | Expected result | Task |
|---|---|---|
| An image selected inside a fence whose delimiters are outside the selection | The note stays unchanged | 3 |
| A selection ending at the start of the next heading | The heading stays outside the callout | 3 |
| A nested gallery beside a PDF | The outer callout stays native and the inner controls survive cleanup | 4 |
| Switching the active type twice with Live Preview open | Only the current type has controls, with no duplicates | 5 |
| A folded, borderless gallery with a forced title | The title and keyboard toggle remain available in either token order | 6, 7 |

## Execution and evidence

- Run Tasks 1 through 9 in order. Task 1 precedes all live checks. Task 5 supplies settings and refresh for Tasks 6 and 7. Finish fold verification in Task 7. Task 10 can proceed once the maintainer authorizes the cleanup. Run R1 even if Task 10 is pending. Require complete evidence before shipping.
- Give independent implementers separate branches and worktrees based on integrated prerequisites. Never share writes. For authorized commits, inspect status and staged diffs, stage only named task files or owned hunks, and use one conventional commit per task. Keep the version change separate. Leave unrelated work untouched.
- After approval, prepare dependencies with `npm ci` in a fresh worktree. For each pure or CSS change, run the named file with `npx vitest run test/options.test.ts` or its equivalent before and after the fix. Confirm the intended failure, then a pass. Use focused local checks only. The lead runs the full command at R1 on the integrated revision and again before each push.
- Check public API declarations in `node_modules/obsidian/obsidian.d.ts` and current official docs before use. Avoid private renderer access and casts to undeclared APIs. Keep unverified behavior open. No DOM test environment is assumed.
- Before each live round the lead supplies matching production artifacts for the integrated revision under test. Run `maxapp remote --fetch main.js "npm ci && npm run build"` and pair the resulting bundle with that revision's manifest and stylesheet. If unavailable, queue those checks for the next build and keep them open. Record actual results separately for Reading view and visible Live Preview clones. A detached post-processor node or a static CSS assertion cannot establish visible behavior.

### Task 1: Fixture vault and live-check protocol

Create `test/fixtures/README.md` and `test/fixtures/vault/`. Use authored wide, tall and square SVGs with visible edge marks, a local filename with balanced parentheses, a sample note and a harmless PDF. Keep missing-file examples separate.

- [ ] In `01-safety.md`, separate native mixed prose, note and PDF cases from valid galleries. Include a linked image between two plain images, a broken image, an unresolved image, a parenthesized URL in a mixed callout and an inner gallery inside an outer callout. Include a captioned image and an existing focus attribute for restoration.
- [ ] In `02-commands.md`, mark exact selection ranges for Task 3. In `03-keyboard.md`, include single and multiple images, carousel dots, links and folded and expanded galleries.
- [ ] In `04-layout.md`, include uppercase and conflicting modes, `|2024`, a 30-image carousel, 12 images at cap 4, explicit and default modes, mismatched proportions and both orders of the override pairs. In `05-type.md`, compare `gallery`, `photo-gallery` and `Photo-Gallery`.
- [ ] Check fixture links and case coverage. Record inputs, expected outcomes and results for checks 4 to 14 in the protocol, including app version, platform, view, theme, pane widths and revision. Use an isolated copy outside the repository. Load the three plugin assets under `.obsidian/plugins/gallery-callout/` there, reload and reopen the fixture note. Check manually if CLI targeting is uncertain. Never fall back to a default vault.

### Task 2: Pure token, type and math helpers

Edit `src/options.ts` and `test/options.test.ts`. Add tests first and rerun that file after implementation.

- [ ] Extend `GalleryOptions` and `parseGalleryMeta` with `title: boolean`. Update every exact-object assertion, including null, undefined, blank and combined metadata. Test both orders and mixed case. Keep `tile`, `fit` and `plain` in CSS. Preserve `MODE_PRECEDENCE` and ignored unknown tokens.
- [ ] Add `DEFAULT_CALLOUT_TYPE = "gallery"` and `normalizeCalloutType(raw: unknown): string | null`. Trim, lowercase and accept a bare name or one complete `[!name]` wrapper. Validate the entire name against `/^[a-z0-9][a-z0-9_-]*$/`. Test spaces around `Photo-Gallery`, bracketed input, empty, malformed, non-string and metadata inputs. Return null on invalid input. Only a missing settings key gets the initial default.
- [ ] Test `isOwnedGalleryContent(nodes)` with image, linked image, break, text and other node variants. Require at least one recognized image item. Permit only whitespace and breaks alongside images. Reject empty, prose and other nodes. Verify existing caption echo suppression. Inspect native width behavior in the fixture before changing numeric caption handling. Preserve real numeric alt text.
- [ ] Extend `carouselIndex(scrollLeft, viewportWidth, gap = 0)` and add `carouselOffset(index, viewportWidth, gap, rtl)`. Use the absolute offset and measured stride in both directions. Keep the zero-width guard and old two-argument tests. For width 400 and gap 8, test 10200 as index 25 and RTL index 2 as -816 and back.
- [ ] Test `nextFocusIndex(current, count, backwards)` for one button and wrap in both directions. Test `lightboxAlt(caption, index, count)` for a caption and the fallback "Image 2 of 3" at index 1.

### Task 3: Safe editor commands and Copy as gallery

Edit `src/insert.ts`, `test/insert.test.ts`, the commands and settings load in `src/main.ts`, and the model and defaults in `src/settings.ts`. Run the insert tests before and after. Keep DOM and editor access outside the pure helpers.

- [ ] Add `GallerySettings.calloutType: string | null`. Default absent data to the Task 2 constant. Validate a present value before use. Until corrected, null disables generation and, from Task 4, enhancement. Replace `GALLERY_SCAFFOLD` with `galleryScaffold(type)` and use `buildGalleryCallout(embeds, type)`. Migrate all imports, callers and old tests, including both default callout assertions. Use pure tests for custom-type output. Verify all three commands with the live setting in Task 5.
- [ ] Reuse the wiki extension filter as `isImageTarget(target)` after removing display and anchor suffixes. Keep extensionless Markdown URLs. Scan balanced Markdown destinations with escapes. Keep `extractImageEmbeds(text)` as the whole-text case of the same scanner. Test `![](https://example.com/a_(1).png)`, escaped delimiters, multiple embeds, caption text, note and PDF exclusions.
- [ ] Give `classifySelection(documentText, from, to)` ordered offsets from the editor, with an exclusive end. Scan in full context, retaining only complete embed spans inside the range. Skip indented code, fenced code with matching backtick or tilde runs, inline code, escaped syntax and enclosing links. Treat an unclosed fence as code through EOF. Test opening and closing delimiters outside the selection, longer fences, a linked image among plain images, partial embeds and malformed syntax. Never convert uncertain input.
- [ ] Return `images` only for full lines with one eligible embed apiece, allowing whitespace and blank separators. Require column zero at the start and line end or the start of the next line at the end. Treat `to.ch === 0` after a selected newline as excluding that next line. Test reversed selections, CRLF, EOF and blank lines. Return `mixed` for other ranges containing intact eligible embeds, including a selection of just the embed inside prose. Otherwise return `none`.
- [ ] In `selection-to-gallery`, check availability without writes and recheck before editing. Replace exactly the selected range for `images`. In `buildSelectionReplacement`, preserve the selected line ending and count any unselected boundary newline once. Inspect `to.line` for the following text after a consumed newline, otherwise `to.line + 1`. Ensure a blank separator before nonblank following content. Selecting either the image or the image plus newline in `![[a.png]]\n# Heading` must yield `> [!gallery]\n> ![[a.png]]\n\n# Heading`. Test the whole resulting document.
- [ ] For `insert-gallery`, pass both cursor-line halves and the following line to `planScaffoldInsert`. Replace that line once, preserve the prefix and suffix verbatim and separate following content from the quote. Splitting `abcdef` after `abc` yields `abc\n> [!gallery]\n> \n\ndef` with the cursor after the empty quote marker. Test start, end, empty line and EOF.
- [ ] Offer `copy-as-gallery` named "Copy as gallery" for `mixed`. The proposed payload is the full callout built from verbatim embeds in order. Await the clipboard write and report success or failure with `Notice`. Never call an editor write method on this path. Verify check 5 including rejected clipboard access and byte-for-byte unchanged note text.

### Task 4: Owned-content gate and active-type marker

Edit `src/enhance.ts`, `src/main.ts` and `styles.css` together. Create `test/styles.test.ts` with `node:fs` assertions for the marker, scoped selectors and absence of fixed-type CSS. Run it before and after. Search both source and CSS for old selectors and `gc-enhanced`.

- [ ] In `galleryPostProcessor`, inspect both the root and descendant callouts independently. Match the active type case-insensitively. Walk only direct content children and their direct paragraph children, including loose text. Treat the plugin's own `.gc-item` caption wrappers as one item. Recognize direct images, image embeds by class or known image target, and anchors enclosing only one image item. Reject all other structures, including nested callouts and non-image embeds. Never descend into them for ownership.
- [ ] Use a single item walk for classification, `ownedItems`, caption wrapping, layout counts, controls and `ownedImages`. Preserve the whole anchor. Preserve the unresolved image chip even without `.image-embed`. Count linked and broken items as layout items and carousel pages. Filter the viewer list to loaded, unlinked images and compute the clicked index from that list. Return on a missing index. Pass through links, broken items, modified clicks and non-primary clicks before suppressing any event.
- [ ] Switch all gallery selectors and consumers atomically to `GALLERY_MARKER = "gc-gallery"`. Cover identity, layout, captions, cursor, padding, title, probe, post-processor, cleanup, viewer click, carousel click, scroll and scrollend in all registered documents. Keep overlay and settings rules separate. Check the nearest callout itself for the marker. Scope title, content, nav, dots and item queries and CSS to owned paths so nested galleries cannot leak into their parent.
- [ ] Feed the active type to the pad probe on load and theme changes. Measure uncorrected theme padding. Limit automatic title hiding to the direct title and observed generated text for this type. Skip `title` and folds. Check the generated title for the default type now and the custom type in Task 5 before generalizing the exact-match heuristic.
- [ ] Make `unenhanceCallout` remove only direct owned controls, unwrap owned captions in place and undo its markers, including on partial failure. Check fixture 01 in both views, including outer cleanup with inner controls intact and the default type beside an inactive type. Defer the live type switch to Task 5.

### Task 5: Scoped cleanup and live settings

Edit `src/enhance.ts`, `src/settings.ts`, `src/main.ts`, `src/options.ts` and `test/options.test.ts`. Run the options tests around changes to validation and controls.

- [ ] Test `carouselControlsWanted(mode, count)` for carousel with one and two items and grid with several. Reuse `syncCalloutState(callout, settings)` for initial render and refresh. Reconcile ownership, effective mode, captions, title, controls and item count idempotently. Remove stale controls on mode changes. Recheck late image loads and failures on the visible DOM using registered capture handlers.
- [ ] Track live render children on load, remove them on detach and failed setup, and clear the registry on plugin unload. Refresh both detached originals and visible clones in open documents. Track window opens and closes, release closed documents and unregister listeners. On disable, sweep all remaining instances, clear body and probe state and close the viewer. Make later child cleanup harmless.
- [ ] Preserve prior values and absence of each changed attribute in clone-safe state. Restore them on deactivation, detach and disable, then remove plugin bookkeeping. Task 7 adds focus and fold behavior through this same lifecycle. Never attach listeners to cloned controls or rely on later inline writes to detached nodes.
- [ ] Add the proposed "Callout type" text field in `getSettingDefinitions` and the older `renderDefinitions` path. Verify the public control type and save hooks first. Keep edits separate from the active setting until valid and committed. Reject invalid edits visibly before mutating settings or calling `saveData`. Test both paths, including clearing, typing a partial value, persistence and recovery from invalid saved data.
- [ ] After a valid save, update commands, body state and padding. Close a stale viewer, remove old-type treatment and recheck all candidates, including previously unmarked ones. Use only supported refresh APIs. If new activation requires rendering again, verify reopening and state the exact limitation in settings help and README. Stale treatment of the old type fails check 10.
- [ ] Update `helpFragment` with the active type, commands and approved tokens. Verify checks 7 and 10 and the default-mode part of check 8 separately in both views. Switch types twice, compare note contents, check generated titles and run all three commands on fixture copies. Edit and reopen, disable and re-enable. Inspect both old and new galleries for stale or duplicate controls.

### Task 6: Layout, column maxima, overrides and folds

Edit `styles.css` and `test/styles.test.ts`. Add failing checks for case-insensitive metadata, pane-based sizing, the single-tile and fit rules, and exclusions in both title-hide rules. Rerun the file after the changes.

- [ ] Match every metadata token case-insensitively, including negations. Scope body defaults to omitted options. Ensure explicit modes displace conflicting defaults across layout, item sizing, padding and controls. Match Task 2 mode precedence even with conflicting mode tokens. Verify explicit grid under a carousel default and the reverse.
- [ ] Replace the 600 px viewport rule. Let N be the explicit or default count, W the content width and G the actual column gap. For grid use `repeat(auto-fill, minmax(M, 1fr))` with M computed in CSS as `min(W, max(120px, (W - (N - 1) * G) / N))`. Use a provisional `--gc-min-tile` for 120 px. For masonry use N as column count and the same preferred minimum as column width. Allow the column width to shrink to the available space. Verify a single column fits below the minimum, including wrappers, links and captions.
- [ ] Identify a lone layout item across accepted DOM shapes, excluding breaks and caption children from the count. Without `tile`, keep grid and masonry full width at natural ratio and carousel contained. With `tile`, route a lone item in any mode to the regular grid track width and effective row height. Exclude it from lone-image expansion and competing masonry and carousel rules. Keep empty tracks so a lone tile cannot stretch across the pane. Ignore `tile` for multiple images.
- [ ] Use a shared fit value on the actual images, including linked, embedded and captioned variants. Resolve competing `.gc-item` cover rules. Default grid and single tiles to cover. Use contain for `fit` without resizing the tile. Preserve natural masonry and contained carousel images for multiple items.
- [ ] Exclude `title` and foldable rows from both `plain` and `.gc-no-title` hide selectors. Confirm the native fold selector in the fixture. Under `plain`, remove box styling and only the callout icon. Preserve the fold indicator. Apply titleless padding only to hidden titles and skip `plain` corrections.
- [ ] Verify checks 8 and 11 to 14 visually at recorded narrow and wide pane widths, mobile and an asymmetric-padding theme. Test grid and masonry maxima through a resize cycle, lone tiles against a populated grid, all token orders, default modes and captions on and off. Leave keyboard evidence to Task 7.

### Task 7: Lightbox, keyboard and carousel accessibility

Edit `src/lightbox.ts`, `src/main.ts`, `src/enhance.ts` and `styles.css`. Extend `test/styles.test.ts` for focus styling. Rerun that file and the focused Task 2 math and focus tests. Test keyboard interaction with the Task 1 fixtures.

- [ ] In Task 5 sync, assign `data-gc-focusable`, a button role, accessible name, visible focus outline and `tabindex="0"` only to a single opener per eligible image while the viewer is enabled in the main window. Reconcile on load, error and setting changes. Limit zoom affordances to those openers. Preserve native link focus. Use Task 5 restoration for all attributes.
- [ ] Delegate Enter and Space in capture phase through the same eligibility and index checks as click. Ignore links, modifiers, stale nodes and unrelated keys. Avoid duplicate activation. Keep carousel handlers in pop-outs and use realm-safe element checks. Do not advertise a pop-out viewer.
- [ ] Extend `Lightbox.open(images, start, opener)` and its callers. Set `role="dialog"`, an accessible name and `aria-modal="true"`, focus Close, cycle Tab and Shift+Tab, preserve arrow navigation, and update alt text and position on every step. Restore focus to a connected opener on close. Release listeners and references on every exit.
- [ ] Use measured slide spacing, including the computed gap and direction, for instant click paging and clamped scroll and scrollend indexing. Update the active class and `aria-current="true"` together on build, click and scroll. Remove stale current attributes. Verify index 25 of 30 and RTL in the fixture.
- [ ] Test native fold access first, for both fold states and every override. If missing, enhance only the owned fold target with a name, focus, button semantics and synchronized expanded state. Delegate Enter and Space to a single native toggle and track pointer changes too. Preserve existing native semantics and restore prior attributes on cleanup.
- [ ] Close checks 4, 6, 7, 8 and 14 in both views. Include plain images around a link, failed loads, modifier clicks, a one-button dialog, focus return, toggling viewer settings, repeated reloads and screen-reader access to folds and dots. Record pop-out limitations separately.

### Task 8: Documentation alignment

Edit `README.md`, `docs/publishing.md`, `CLAUDE.md`, `docs.md` and `src/docs.md` against the observed results from Tasks 3 through 7.

- [ ] Distinguish the published release from branch behavior. Verify install links and current status before claiming submission or availability. Document active type, validation, all commands, clipboard format, native fallback, keyboard controls, captions, pane maxima and every override. Cover the lone-tile exception in masonry and carousel, fold access and observed reopen or platform limits.
- [ ] State that thumbnail caption settings do not suppress viewer captions. Disclose settings storage, the two commands that edit notes, clipboard writes by "Copy as gallery", no telemetry and remote image loads by the note and viewer. Avoid blanket claims of no network requests.
- [ ] Replace the obsolete publishing URL, bot PR, old tag push and unverified readiness and lint claims. Link the audit's official submission and entry guidance. Describe the approved version, branch preview, draft and directory feedback sequence below. Update developer notes for the marker, token handling, cleanup and focused checks.
- [ ] Review each claim against the fixture record. Check links and search README and publishing instructions for stale wording. Complete check 9 after Task 10.

### Task 9: CI and release gates

Edit `.github/workflows/release.yml` for the workflow step. Only the lead handles the later gates. Each external action requires explicit authorization covering that action. A successful gate grants no permission for the next one.

- [ ] Keep the existing tag trigger and draft assets. Between `npm ci` and `npm run build`, add `npm run lint` and `npm test`. Inspect the workflow for failure propagation and ordering before `gh release create`. Do not push a test tag.

### Task 10: Privacy cleanup and cleared screenshots

This work needs authorization covering historical document edits and replacement images. If it is outside the approved scope, leave check 9 open and continue independent verification.

- [ ] Redact personal paths, vault identifiers and identifying fixture details at the tip in `docs/superpowers/notes/2026-07-21-spike-findings.md`, `docs/superpowers/plans/2026-07-21-gallery-callout.md` and affected July specs. Leave history and the research note unchanged.
- [ ] Replace the four `docs/img/*.png` screenshots with cleared fixture captures at the existing paths. Inspect content and metadata for personal information. Verify README references and alt text against the replacements.
- [ ] Run `grep -rIlE '/(home|Users)/' README.md CLAUDE.md docs.md docs src/docs.md test/fixtures` and inspect filenames only. Expect no matches, exit 1. Treat errors separately. Review vault names and other identifiers manually without reproducing them. Finish check 9 before returning to Task 9's gates.

## Release gates

- [ ] R1. The lead runs `maxapp remote "npm ci && npm run lint && npm test && npm run build"` on the integrated revision. Record the revision, output and exit status for check 1. Record each result for checks 4 through 14. Missing checks block shipping. Audit public APIs and version guards, including settings controls, window events and element helpers. Test the declared 1.6.0 minimum and the modern settings path. Escalate missing or failed compatibility evidence at R2. Never claim an untested minimum.
- [ ] R2. Obtain the maintainer's version and compatibility decisions before editing release files. Recommend a fresh `1.1.0`, with `1.0.1` as the alternative. Leave `1.0.0` untouched. Resolve any minimum-version issue and test the approved minimum before proceeding. From a clean worktree and index, apply any approved manifest minimum first, then run `npm version <approved-version> --no-git-tag-version`. The package version script runs `version-bump.mjs` and stages `manifest.json` and `versions.json`. Inspect staged and unstaged diffs, including `package.json` and `package-lock.json`. Verify both lockfile version fields, package and manifest equal the approved version, its versions-map entry equals the approved minimum and older entries remain intact. Check no tag was created.
- [ ] R3. Before any authorized push, verify the approved version again on the exact candidate and repeat R1's remote command. Require complete live evidence and check 9. With separate authorization, push the reviewed branch and run the directory preview scan before tagging if available. Resolve findings or record why the scan is unavailable. Merge only with approval and passing checks. Reverify the default-branch source, version and build after merge. Repeat affected checks if the candidate changes.
- [ ] R4. Only with explicit tag and push approval, tag the verified default-branch commit with the exact approved version, without a prefix. Confirm the tag target and version before pushing it. Verify the resulting workflow and draft for checks 2 and 3. Require exactly `main.js`, `manifest.json` and `styles.css`. Compare the bundle SHA-256 with a clean production build of the tagged source under the same toolchain and compare the other files with that commit. Stop on mismatch. Obtain approval for release text and publication, verify the public release, then submit only under separate authorization.

## Acceptance check map

| Check | Evidence | Check | Evidence |
|---|---|---|---|
| 1 Suite | R1, R3 | 8 Mode, gap, RTL, fold, pane, mobile, theme | Tasks 5 to 7 |
| 2 Version and tag | R2 to R4 | 9 Docs and screenshots | Tasks 8 and 10 |
| 3 Assets and hash | R4 | 10 Callout type | Task 5 |
| 4 Safety | Tasks 4, 5 and 7 | 11 Fit | Task 6 |
| 5 Commands | Task 3 | 12 Column maxima | Task 6 |
| 6 Keyboard | Task 7 | 13 Overrides | Task 6 |
| 7 Disable and re-enable | Tasks 5 and 7 | 14 Combinations | Tasks 6 and 7 |
