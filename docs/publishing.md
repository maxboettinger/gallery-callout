# Publishing to the Obsidian community plugin directory

Everything in the repo is release-ready. These are the remaining steps — they involve
pushing tags and submitting to Obsidian, so they're left to a human.

## 1. Push the release

```bash
git push origin main
git push origin 1.0.0   # tag already exists locally? create it first: git tag 1.0.0
```

Pushing the tag triggers `.github/workflows/release.yml`, which builds the plugin and
creates a **draft** GitHub release with `main.js`, `manifest.json`, and `styles.css`
attached as individual assets (exactly what Obsidian requires — no zip).

Requirements the workflow already satisfies:

- Tag name **exactly matches** `manifest.json`'s `version` (`1.0.0`, no `v` prefix).
- Release assets are individual binaries, not an archive.

Then open the draft release on GitHub, write short release notes (the README's feature
list is a good source), and **publish** it.

## 2. Submit the plugin

Per [Submit your plugin](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin):

1. Make sure `manifest.json` at the HEAD of `main` is accurate (it is: id
   `gallery-callout` — unique, no "obsidian" in it; semver version; `minAppVersion`
   1.6.0; `isDesktopOnly` false).
2. Go to [community.obsidian.md](https://community.obsidian.md), link your GitHub
   account to your profile.
3. Submit the repository URL `https://github.com/maxboettinger/gallery-callout` and
   agree to the developer policies.

Review typically takes a while; automated checks run first (the
[obsidian-releases](https://github.com/obsidianmd/obsidian-releases) bot comments on
the PR it opens for you). Common bot complaints are already handled here: LICENSE
present (MIT), README describes purpose and usage, release assets attached, eslint
(`eslint-plugin-obsidianmd`) passes with zero warnings.

## 3. After acceptance

- The directory reads `manifest.json` from the repo's default branch — keep it
  committed and accurate.
- New releases: `npm version <x.y.z>` (syncs `manifest.json` + `versions.json` via
  `version-bump.mjs`), commit, `git push && git push origin <x.y.z>`, publish the
  draft release. Users get the update automatically.
- If a release ever needs a newer Obsidian API, raise `minAppVersion` — that's what
  `versions.json`'s version→minAppVersion map is for.

## Until it's listed

The README's install section points users at BRAT
(`maxboettinger/gallery-callout`); once the plugin is accepted, move the community
install instructions to the top of that section.
