# Changelog

## 1.0.3

- Read the whole index when `GIT_LITERAL_PATHSPECS` is set. The check used to see no paths and pass.
- Accept a folder of a commit, such as `HEAD:docs`, and a commit search, such as `:/message`, in `--ref` and `--since`. Both stopped with "Needed a single revision".
- Give a clear error when the options of `lintPaths` are `null`.
- Link the new website, https://git-pathlint.vijaymisal.tech, from the npm page.

## 1.0.2

- Set the npm `author` field to Vijay Misal (https://github.com/vjymisal0) and list `funding` URLs in the same form as the other packages.
- Ship CHANGELOG.md in the package.
- Add CI and a tag-triggered release workflow that publishes to npm with provenance, creates the GitHub release and mirrors to GitHub Packages.
- README follows the package standard: badges, License and Support sections.

## 1.0.1

- Link the GitHub repository and issue tracker from the npm page.

## 1.0.0

- Initial release: find case collisions, Unicode filename conflicts and Windows-incompatible paths in the Git index, a commit or a branch, with a CLI and a JavaScript API.
