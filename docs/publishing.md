# Publishing to the Obsidian Community directory

This guide covers the first directory release. The maintainer approves the version, each push, the tag, the publication and the submission separately.

## Status on 2026-12-14

- The latest public release is [0.1.0](https://github.com/maxboettinger/gallery-callout/releases/tag/0.1.0).
- `manifest.json` on `main` says `1.0.0`, but no public release has that version.
- The tag `1.0.0` exists and points to older source (`af9e789`). Leave it there and do not reuse it.
- The plugin has no public directory listing. Public pages do not show whether a submission has been started.
- The next version is not decided. Steps below write it as `<version>`.
- `minAppVersion` is `1.6.0`. The development version was tested on 1.6.2 and 1.15.1, not on 1.6.0.

Check these points again before you start.

## Official guidance

- [Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin)
- [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
- [Developer policies](https://docs.obsidian.md/community-directory/developer-policies)
- [Set up and claim](https://docs.obsidian.md/community-directory/set-up-and-claim)
- [Manage an entry](https://docs.obsidian.md/community-directory/manage-entry)

## 1. Verify the candidate

1. Run the full check on a clean checkout and keep the output. Every command must exit 0.

   ```bash
   npm ci && npm run lint && npm test && npm run build
   ```

2. Complete the manual checks in the [fixture guide](../test/fixtures/README.md). An open or failed check blocks the release until the maintainer decides on it.
3. Compare the README with the observed results. Confirm that every screenshot shows current behavior and contains only images you may publish.

## 2. Set the version

1. The maintainer chooses a new `x.y.z` version and confirms the minimum app version. Test that minimum. If it changes, edit `minAppVersion` in `manifest.json` first.
2. From a clean worktree, update the version files without creating a tag:

   ```bash
   npm version <version> --no-git-tag-version
   ```

   This updates `package.json` and `package-lock.json`. The `version` script also updates and stages `manifest.json` and `versions.json`.
3. Check that all four files contain the new version, that `versions.json` maps it to the approved minimum and that its older entries are unchanged. Then commit the four files.
4. Repeat the full check from step 1. Keep the README's release notice and install instructions tied to the current public release.

## 3. Preview the branch

1. Push the reviewed branch.
2. If the directory already has an entry you can manage, open it, select **Review branch**, enter the branch and select **Run preview scan**. Fix the findings. If there is no entry yet, record that the scan was not available.
3. Merge after approval and passing checks. Verify the version and the build again on `main`. The directory reads `manifest.json` from the default branch.

## 4. Create the release

1. Tag the verified commit on `main`. The tag must equal the manifest version, without a `v`.

   ```bash
   git tag <version> <commit>
   git push origin <version>
   ```

2. The tag starts the [release workflow](../.github/workflows/release.yml). It installs dependencies, runs lint and tests, then builds the plugin. It creates a draft release only if all four commands pass.
3. Check that the draft contains exactly `main.js`, `manifest.json` and `styles.css`.
4. Compare the SHA-256 of the draft's `main.js` with a clean production build of the tagged commit, made with the workflow's Node.js version. Compare the other two files with that commit. Stop if anything differs.
5. Write the release notes and publish the draft.
6. Open the public [latest release](https://github.com/maxboettinger/gallery-callout/releases/latest). Verify that it shows the approved version and that all three downloads match the files you checked in the draft. Only then update the README's release notice and install instructions.

## 5. Submit

1. Sign in at [community.obsidian.md](https://community.obsidian.md) with an Obsidian account and connect the GitHub account that owns the repository.
2. Under **Plugins**, select **New plugin** and enter `https://github.com/maxboettinger/gallery-callout`.
3. Read and accept the developer policies, then submit.
4. The directory scans the manifest, the release files and the source, and shows the results on the entry page. Errors block installation from within Obsidian. To fix them, change the repository and publish a new release with a higher version. Never move a published tag.

## After the listing

- Add the directory to the top of the README's install section.
- Repeat steps 1 to 4 for each new version. The directory scans every release. To start a scan earlier, select **Check for new releases** or **Request review** in the entry's menu.
- Raise `minAppVersion` when a release needs a newer Obsidian API.
