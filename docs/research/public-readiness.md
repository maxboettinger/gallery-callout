# Gallery Callout public readiness

Status: research note, not an approved design. Max's five design preferences and his two token combinations are recorded under "Max's preferences" as stated behavior. Names stay provisional. No implementation or release is approved. Commit `fe9c918`. No runtime test was run for this note; every behavior below comes from reading code or docs. Live checks are listed as hypotheses.

## Question

What blocks a public directory submission of Gallery Callout, and what should change first?

## Result

The directory release requirement is unmet: `manifest.json` says `1.0.0`, but the only release is [0.1.0](https://github.com/maxboettinger/gallery-callout/releases/tag/0.1.0). The repository is already public. The code also has correctness gaps. Fix the gaps and the docs, publish a matching release, then submit.

Max's five design preferences (callout type, selection commands, first directory release scope, column maxima, per-gallery overrides) fix the behavior; names stay provisional. See "Max's preferences". All local links are immutable blob links at commit `fe9c918`.

## 1. Directory requirements

Sources: [submit plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin), [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), [developer policies](https://docs.obsidian.md/community-directory/developer-policies), [manage entry](https://docs.obsidian.md/community-directory/manage-entry).

- Release tag must equal the `manifest.json` version, with `main.js` and `manifest.json` attached as binaries. `styles.css` is generally optional, but mandatory here because this plugin's layouts live in it.
- The directory reads the manifest at the HEAD of the default branch and, per the docs, "verifies that the build matches what's committed".
- README, LICENSE, unique `id` without "obsidian", description of at most 250 characters ending in a period. [manifest.json](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/manifest.json) passes these.
- Policy: network use must be disclosed in the README. See privacy fix below.

Release state, verified by lead: the only public release is `0.1.0` with all three assets. `git ls-remote` shows origin `main` at `fe9c918` and tag `1.0.0` at `af9e789`, which predates `plain` and the lone-image rule. No directory listing was found.

Recommendation, not a directory rule: tag the fixed commit with a fresh semver version, for example `1.1.0` via `npm version minor`, and do not retag `1.0.0`. Attaching exactly the three build files is also a recommendation.

## 2. Product fixes, confirmed in code

| Issue | Evidence | Remedy |
|---|---|---|
| Selection command drops mixed content | [main.ts:78-87](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L78-L87) | See below |
| Embed regex breaks on `![](https://x/a_(1).png)`: `[^)]*` stops at the first `)` | [insert.ts:7](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/insert.ts#L7) | Balanced-paren scan |
| `[![a](b.png)](https://link)` loses its link; embeds inside code fences are extracted | [insert.ts:13-19](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/insert.ts#L13-L19) | Treat as not complete image lines |
| Every `[!gallery]` is claimed, including callouts with prose or nested notes | [enhance.ts:12-24](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L12-L24), [styles.css:4-30](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/styles.css#L4-L30) | Scope to owned direct images |
| `galleryItems` takes all `.internal-embed`, so a note or PDF embed is wrapped and flattened | [enhance.ts:6-10](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L6-L10) | Select only owned images: direct items, the same items inside `.gc-item` wrappers, and broken or unresolved image embeds, which may lack `.image-embed` |
| Lightbox collects every `img` inside the callout, so images in an embedded note open as gallery items | [main.ts:100-116](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L100-L116) | Use the same owned-image selector |
| Click handler always calls `preventDefault`, so linked images and ctrl/cmd/shift clicks lose their default action | [main.ts:109-110](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L109-L110) | Return early for `a > img` and modified clicks |
| Default mode change reaches open notes through CSS, but carousel controls are built only in `onload` | [enhance.ts:152-157](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L152-L157), [main.ts:95-98](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L95-L98) | Rebuild controls on settings save, or document a reopen |
| Lightbox lacks `role="dialog"`, `aria-modal`, initial focus, focus trap, focus restore and image alt | [lightbox.ts:16-22](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/lightbox.ts#L16-L22), [lightbox.ts:31](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/lightbox.ts#L31) | Follow the [W3C modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) |
| Thumbnails open the lightbox by click only, with no keyboard access | [main.ts:42](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L42) | Make owned images focusable and open on Enter or Space |
| Active dot is only a class | [enhance.ts:124](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L124) | Add `aria-current="true"` |
| Insert command run mid-line pulls the rest of the line into the callout | [main.ts:70-74](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L70-L74) | Guard: put the suffix on its own line after the callout |
| Converting a selection that ends in a newline joins a following heading to the last callout line | [main.ts:84](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L84), [insert.ts:23](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/insert.ts#L23) | Guard: keep the trailing line break |
| Cleanup queries all descendants, so it also removes controls of a nested gallery | [enhance.ts:32-41](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L32-L41) | Undo only what this callout owns; leave inner controls alone |

Selection command remedy (Max's preference). One click only when the selection is complete image lines, one embed per line, no fence, no surrounding prose:

```
![[a.png]]            -> one-click gallery
Trip notes            -> command hidden
![[a.png]]
```

Mixed selections get a separate command, "Copy as gallery". It copies the image embeds, in order, to the clipboard and never edits the note. Cleanup must undo any new class or DOM in `unenhanceCallout` ([enhance.ts:27-43](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L27-L43)), and mixed callouts fall back to native rendering.

## 3. Hypotheses to test live

Each needs one fixture note and a pass or fail.

- Case: `[!gallery|GRID]`. The parser lowercases ([options.ts:23](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/options.ts#L23)); CSS `~=` matches are exact ([styles.css:42](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/styles.css#L42)). The layout and the JS may disagree.
- Dot drift: carousel `gap` ([styles.css:88](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/styles.css#L88)) is not in the page math ([options.ts:50-53](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/options.ts#L50-L53)).
- RTL carousel: negative `scrollLeft` clamps to page 0.
- Narrow split pane on desktop: the breakpoint is viewport based ([styles.css:150](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/styles.css#L150)), so columns may stay at 3 to 6. Preference 4 needs a pane-width rule, not the viewport breakpoint.
- `plain` hides the title ([styles.css:189](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/styles.css#L189)) and may hide the control of a [foldable callout](https://help.obsidian.md/callouts) such as `> [!gallery|plain]-`. The title heuristic ([enhance.ts:176-183](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L176-L183)) has the same risk. Max's required outcome is that the fold control stays reachable (preference 5, check 14), so a failure is a defect to fix.
- `![[a.png|2024]]`: Obsidian documents this form as a [native width](https://help.obsidian.md/embeds), so it is likely not read as a caption ([enhance.ts:191](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/enhance.ts#L191)).
- Pop-out windows: `instanceof HTMLImageElement` ([main.ts:104](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L104)) may fail for elements from another window, and the overlay and probe use the main `document` ([lightbox.ts:64](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/lightbox.ts#L64)). If it fails, use `instanceOf` and `activeDocument`, or keep it documented.
- Theme padding, broken images, default layout and mobile: keep the checks in section 7.

## 4. Documentation fixes

- [publishing.md:37-41](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/docs/publishing.md#L37-L41) describes a bot PR. The current flow is a directory scan with feedback in the entry page. Also stale: the old docs URL at line 27, the `1.0.0` push at line 10, and "release-ready" at line 3.
- [publishing.md:40-41](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/docs/publishing.md#L40-L41) claims lint passes with zero warnings. Re-run before claiming.
- [README.md:16](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/README.md#L16) says "submission pending". Submission state is unknown, so reword.
- [README.md:26](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/README.md#L26) points at the latest release, which is `0.1.0`. Until the new release is public, state that.
- Caption contradiction: [README.md:85](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/README.md#L85) says the lightbox always shows captions. [README.md:97](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/README.md#L97) says only when captions are enabled. Code decides ([main.ts:113](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/src/main.ts#L113)): align both lines with it.
- [README.md:160](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/README.md#L160) says the plugin writes only its settings file. Proposed text: "No telemetry, and the plugin makes no requests of its own. The editor commands Insert gallery and Turn selected images into gallery change the open note when you run them. Copy as gallery writes only to the clipboard. Remote images you embed load from their own host, in the note and in the image viewer."
- Screenshots in `docs/img/`: reuse rights are unverified. Replace them with cleared samples.
- Old design docs contain personal paths: [spike-findings](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/docs/superpowers/notes/2026-07-21-spike-findings.md) lines 4 and 60, and [the plan](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/docs/superpowers/plans/2026-07-21-gallery-callout.md) lines 21, 264, 270-273, 284, 296, 319 and 1444. Several specs and the plan also name a personal vault. Redact in the tip without quoting. History keeps them. Rewriting history is not recommended.

## 5. Type collisions

Other styling uses the same callout type. None of this was tested live, so no conflict is claimed.

- [Obsidian Figure Layouts](https://github.com/bluebeard63/obsidian-figure-layouts/blob/main/README.md) documents the identical `[!gallery|2]` and treats the title as a shared caption.
- [Blue Topaz](https://github.com/whyt-byte/Blue-Topaz_Obsidian-css/blob/master/theme.css#L25830-L25865) targets grid metadata independently of this plugin.
- [Modular CSS Layout](https://efemkay.github.io/obsidian-modular-css-layout/gallery-cards/) uses `> [!NOTE|gallery]`, a different syntax.

Preference (Max, not an approved design): `[!gallery]` stays the default. Each vault has exactly one active callout type, for example `[!photo-gallery]`. Only the active type gets CSS, controls, the lightbox and generated callouts. Changing the type rewrites no notes, and the previous type stops getting this plugin's treatment. Accepting both types as aliases would not isolate anything.

## Max's preferences

Max stated these five preferences and two token combinations. Behavior is fixed as written. Names, tokens and spelling are provisional. No implementation or release is approved.

1. Callout type. `[!gallery]` stays the default. Each vault has exactly one active type, for example `[!photo-gallery]`. Only the active type gets CSS, controls, the lightbox and generated callouts. Changing the type rewrites no notes, and the previous type stops getting this plugin's treatment. Section 5 gives the collision evidence.
2. Selection commands. An image-only selection converts in one click. A mixed selection gets "Copy as gallery", which copies the image embeds in order to the clipboard and never edits the note. The line restrictions in section 2 remain proposals.
3. First directory release. It ships after the safety, fold, link, keyboard and packaging fixes. It includes an opt-in full-image fit, with crop still the default. Column counts follow the pane width, as item 4 sets out. Item 5 adds per-gallery overrides to the same release. Evidence for the pane width: the narrow-pane hypothesis in section 3. [Minimal](https://minimal.guide/image-grids) offers fit in reading view only. Context menu and viewer gestures are deferred (section 6).
4. Column maxima. An explicit column count on grid and masonry is a maximum. With enough images, `[!gallery|4]` drops below four columns when a pane gets too narrow for usable thumbnails, and returns to four when the pane widens. It never exceeds four. No pixel threshold is approved.
5. Per-gallery overrides, first directory release. Each callout sets overrides as tokens. `title` forces the title visible. `tile` renders a single image as a tile, cropped to fill it. `fit` makes that tile show the whole image inside it instead of cropping. Each token controls one aspect, and token order does not matter. Without an override, the callout behaves as it does today. Native fold controls stay accessible by keyboard and screen reader under every override.

Worked examples (token names provisional):

- A lone photo in `[!gallery]` renders full width at its natural aspect ratio today (commit 499fefc).
- `[!gallery|tile title]` renders that photo as one cropped grid tile with its title shown.
- `[!gallery|tile fit]` renders that photo as a tile with the whole image visible inside it. Where the photo's proportions differ from the tile, empty space remains. `[!gallery|fit tile]` renders identically.
- `[!gallery|plain title] Trip photos` shows "Trip photos" above the images, without the callout box. Fold controls stay accessible: `> [!gallery|plain title]-` keeps its fold control reachable by keyboard.

## Open choices

Not blocking. None of these stops the research or the fix list. Max decides them when they reach implementation.

1. Version: `1.1.0` (recommended, new features) or `1.0.1`.
2. Names and spelling: the fit token, the override tokens, the callout type setting, the setting names, and the pane-width thresholds for column drops. Max's preferences fix the behavior only.

Recommendation: keep current settings keys and syntax for existing users, with no broad feature flags. Overrides and column maxima use per-callout tokens. Keyboard access to thumbnails and the dialog belongs in the fixes.

## 6. Deferred

Media indexing and a vault-wide view (a spec non-goal, [spec:20-24](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/docs/superpowers/specs/2026-07-21-gallery-callout-design.md#L20-L24)), full pop-out support, history rewrite, a plugin-owned RTL layout unless the test fails, a context menu on images, and viewer gestures such as swipe, pinch and zoom, as in [Paipa Gallery](https://github.com/paipa03/obsidian-paipa-gallery).

## 7. Proposed release acceptance checks

CI addition: [release.yml](https://github.com/maxboettinger/gallery-callout/blob/fe9c9184c3bf6e14c46084e8547ab4a29f3eb1d6/.github/workflows/release.yml#L15-L33) only builds. Run `npm run lint` and `npm test` before `gh release create`. Optional: `actions/attest-build-provenance` per the [GitHub guide](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations). Before tagging, run **Run preview scan** on the branch in the directory entry ([manage entry](https://docs.obsidian.md/community-directory/manage-entry)).

1. `npm ci && npm run lint && npm test && npm run build` exit 0.
2. `manifest.json`, `versions.json` and the tag carry the same version. The tag points at a commit containing the built source.
3. The draft has exactly three assets, and `main.js` hash matches a local build.
4. Fixture note: mixed callout, nested note embed, PDF embed, linked image, parenthesis URL, broken image. None is flattened or intercepted. A nested gallery keeps its controls when the outer one is cleaned up.
5. Selection command: complete lines convert; mixed text, code fences and linked images do not convert. Copy as gallery copies the image embeds in order and leaves the note unchanged. Insert mid-line keeps the suffix outside the callout; a selection ending in a newline does not join the next heading.
6. Keyboard: tab to a thumbnail, open, focus lands in the dialog, Escape returns focus, dots expose the current page.
7. Plugin disabled: galleries degrade to a plain callout. Re-enable: no orphaned controls.
8. Default mode change with a note open; carousel `gap`, RTL, `plain` with fold, narrow pane (column maxima, preference 4), mobile, one asymmetric-padding theme. Each fold control stays reachable by keyboard under every override.
9. Docs: privacy text, caption lines, install links, screenshots, and the column maxima and overrides match the shipped behavior.
10. Callout type: with `photo-gallery` active, `[!gallery]` gets no plugin CSS, controls or lightbox. Changing the type rewrites no note.
11. Fit: crop stays the default. With the opt-in fit, every image shows uncropped at a narrow and a wide pane width.
12. Column maxima: with `[!gallery|4]` and enough images to fill four columns, columns read 4 at a wide pane, fewer at a narrow pane, 4 again when widened, and never more than 4. Test at two pane widths and record them, since no threshold is approved.
13. Overrides: with no override, a lone photo renders as before. `[!gallery|tile title]` renders one cropped grid tile with its title visible. `title` and `tile` each also work alone.
14. Combinations, each also tested with the tokens in reverse order:
    - (a) `[!gallery|plain title] Trip photos` and `[!gallery|title plain] Trip photos`: "Trip photos" shows above the images, and the callout background, border and icon are absent. With `> [!gallery|plain title]-`, the fold control is reachable by Tab and toggles with Enter and Space.
    - (b) `[!gallery|tile fit]` and `[!gallery|fit tile]` with one image whose proportions differ from the tile: the tile has the grid tile dimensions at that pane width, the whole image is visible inside it with no edge cut off, and empty space remains on the sides.
    - (c) `[!gallery|tile]` with the same image: the image fills the tile and its overflow is cropped.

## Open question

- Does `minAppVersion` 1.6.0 match the APIs used, given the settings tab targets 1.13+ with a fallback? Test on 1.6.0.
