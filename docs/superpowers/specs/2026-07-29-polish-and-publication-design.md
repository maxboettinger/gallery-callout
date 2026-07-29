# Polish & publication readiness — design

**Date:** 2026-07-29
**Goal:** Fix the remaining known issues, modernize the settings tab, and make the repo publication-ready for the Obsidian community plugin directory, with a README that reads like current, popular plugins.

## 1. Click affordance on gallery thumbnails

Users get no visual hint that thumbnails open a lightbox. Fix is pure CSS keyed off a new
body class, following the existing two-level body-state pattern:

- `applySettingsToBody()` adds `gc-lightbox` to `body` when the **Open lightbox on click**
  setting is on; `clearBodyState()` removes it. (The affordance must track the setting —
  advertising a click that does nothing would be worse than no affordance.)
- Stylesheet: under `body.gc-lightbox`, gallery content images get `cursor: zoom-in`, and —
  only within `@media (hover: hover)` to avoid sticky hover states on touch — a subtle
  brightness lift with a short transition. No transforms (masonry/carousel item boxes clip
  via `overflow: hidden`; a scale would jitter layout), no new JS.

## 2. Carousel controls under Live Preview cloning

**Symptom (flagged in a prior debugging session):** carousel prev/next buttons (and paging
dots) can be inert in Live Preview.

**Root cause (matches the documented LP-cloning trap):** `GalleryEnhancer` attaches its
click/scroll listeners to the *original* rendered elements via `registerDomEvent`. Live
Preview clones rendered callout DOM; clones keep classes/attributes but not listeners, so a
cloned carousel has working CSS but dead buttons, and its dots never update (the `scroll`
listener is likewise bound to the original `.callout-content`).

**Fix — delegate all carousel behavior at the document level,** exactly like the lightbox
(which already survives cloning for this very reason):

- Extend the existing capture-phase `document` click handler in `main.ts`: a click on a
  `.gc-nav`/`.gc-dot` inside a gallery callout scrolls that callout's `.callout-content`
  (`prev/next`: `scrollBy` ±`clientWidth`; dot *i*: `scrollTo` `i × clientWidth`), then
  `preventDefault`/`stopPropagation`. Runs regardless of the lightbox setting.
- Dots active-state: one capture-phase `document` `scroll` listener (scroll doesn't bubble;
  capture still observes it) that, when the scrolling element is a gallery carousel's
  `.callout-content`, recomputes the active dot from `scrollLeft / clientWidth`.
- `GalleryEnhancer` keeps *building* the nav/dots DOM (structure survives cloning) but drops
  all per-element listeners.
- New pure helper `carouselIndex(scrollLeft, viewportWidth)` in `options.ts` (unit-tested)
  shared by the dot updater, replacing the inline `Math.round` math.

**Verification:** in the dev vault via `obsidian-cli` — reload plugin, open the carousel
test note in Live Preview, drive real clicks on the nav buttons (CDP), confirm scroll
position and dot state change; regression-check Reading view.

**Found during verification (deeper root cause):** Chromium cancels *smooth* programmatic
scrolling on `scroll-snap-type: mandatory` containers outright — the buttons never
scrolled even where their handlers survived cloning. Paging is therefore instant (the
mandatory snap settles the exact position), the active dot is updated synchronously in
the click handler, and a delegated `scrollend` listener (plus `scroll`) keeps dots in
sync for user swipes. Also fixed: the affordance body class was renamed
`gc-lightbox-enabled` after `gc-lightbox` collided with the lightbox overlay's own class
(body picked up the overlay's `position: fixed` styling and the overlay's
click-inside-lightbox guard matched every click, blocking the lightbox entirely).

## 3. Declarative settings tab (`getSettingDefinitions`)

`eslint-plugin-obsidianmd` warns the tab won't appear in Obsidian 1.13+ settings search.
Adopt the declarative API fully: replace the imperative `display()` with
`getSettingDefinitions()` (dropdown/slider/toggle controls keyed by the `GallerySettings`
property names, plus a "How to use" group whose help block is a `render` item reusing the
`gc-settings-help` styling). Override `setControlValue` to write the setting and call
`plugin.saveSettings()` so body-level state still applies live.

**Consequence (revised during implementation):** the public Obsidian build in the dev
vault is still 1.12.4 — the declarative renderer hasn't shipped to everyone. So instead
of bumping `minAppVersion`, `display()` stays overridden: on 1.13+ it defers to
`super.display()` (declarative), on older versions it falls back to a small imperative
walk over the same definitions. `minAppVersion` remains `1.6.0`.

## 4. Publication prep

- Version → **1.0.0** across `manifest.json`, `package.json`, `versions.json`
  (`"1.0.0": "1.13.0"`).
- Manifest audit against the submission requirements (id uniqueness/no "obsidian", semver,
  description phrasing). Release workflow already uploads `main.js`/`manifest.json`/
  `styles.css` as individual assets with tag = version — verified, unchanged.
- A `docs/publishing.md` checklist with the exact remaining human steps (tag push, release
  publish, community.obsidian.md submission). **No external submission is performed.**

## 5. README & docs polish

- README: badges (release, downloads, license), tightened structure matching current
  popular plugins (screenshots near top, install section covering the future community
  install + BRAT, a Development/Contributing section), mention of the new hover affordance
  where relevant, Known limitations kept accurate (pop-out lightbox note updated if the
  delegation work changes behavior — it does not; the listener still binds to the main
  window's `document`).
- `CLAUDE.md` updated where architecture moved (carousel behavior now delegated in
  `main.ts`; settings tab declarative).

## Out of scope

Pop-out window support, masonry height token, localization of the auto-title heuristic —
all remain documented limitations.
