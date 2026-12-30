# git-pathlint

Catch filenames that can break a Git checkout on Windows or macOS.

[![npm version](https://img.shields.io/npm/v/git-pathlint.svg)](https://www.npmjs.com/package/git-pathlint)
[![npm downloads](https://img.shields.io/npm/dm/git-pathlint.svg)](https://www.npmjs.com/package/git-pathlint)
[![CI](https://github.com/vjymisal0/git-pathlint/actions/workflows/ci.yml/badge.svg)](https://github.com/vjymisal0/git-pathlint/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Source on GitHub](https://github.com/vjymisal0/git-pathlint) · [Report an issue](https://github.com/vjymisal0/git-pathlint/issues)

If a pull request adds `src/button.tsx` next to `src/Button.tsx`, Linux can keep both files. A teammate on a case-insensitive filesystem may see just one. **git-pathlint** checks the names recorded by Git, so you can find the conflict before anyone checks out the branch.

```sh
npx git-pathlint
```

```text
[case-collision] "src/Button.tsx", "src/button.tsx"
  These names differ only by case. Pick one spelling or use distinct names.

Checked 42 paths. Found 1 issue.
```

The default check reads the full Git index, including staged additions and renames. Run it from any subdirectory. It leaves your files, index and history alone. No runtime dependencies.

## Check only new problems

```sh
# Check your next commit against the current one.
npx git-pathlint --since HEAD

# Check a branch against a base without switching branches.
npx git-pathlint --ref feature --since main
```

`--since` compares two complete snapshots. If `main` already has `src/Button.tsx` and `feature` adds `src/button.tsx`, the report includes both paths. Checking only the changed filenames would miss that pair. Unchanged problems stay out of the report, so you can introduce the check incrementally.

Use refs available in the local clone. For a pull request, fetch the base branch and pass its merge base to `--since` if you want to isolate the branch's changes.

## What it catches

| Report code | Example | What to change |
| --- | --- | --- |
| `case-collision` | `assets/Logo.svg` and `assets/logo.svg` | Make names distinct even when case is ignored. |
| `unicode-collision` | `caf\u00e9.txt` and `cafe\u0301.txt` | Pick one Unicode spelling. The terminal escapes both names so the difference is visible. |
| `file-directory` | A file named `docs` and a folder named `Docs/` | Rename the file or the directory. |
| `windows-reserved` | `NUL.json`, `aux/`, `COM1.log` | Change the device name before the first dot. |
| `windows-character` | `reports/12:30.csv` | Replace the colon or other unsupported character. |
| `windows-ending` | `cache./` or a filename ending in a space | Remove the trailing period or space. |
| `path-length` | A relative path that exceeds `--max-path` | Shorten the path or adjust the chosen budget. |

The check includes directory spellings. For example, `Images/a.jpg` and `images/b.jpg` flag the inconsistent directories even though the filenames differ. A problematic directory appears once per rule, with a trailing slash.

## Use it in CI or a pre-commit hook

```sh
npm install --save-dev git-pathlint
```

Add a script to `package.json` and run `npm run check:paths` before committing or after checkout in CI.

```json
{
  "scripts": {
    "check:paths": "git-pathlint"
  }
}
```

To inspect a commit even when your computer cannot check it out, use a bare clone and run `git-pathlint --ref HEAD` inside it.

## Command reference

| Command | Input |
| --- | --- |
| `git-pathlint` | All paths in the index, excluding untracked files |
| `git-pathlint --ref HEAD` | Files in a commit, tag or tree |
| `git-pathlint --ref HEAD:docs` | Files in one folder of a commit, with paths relative to that folder |
| `git-pathlint --since HEAD` | The index, with findings already present in `HEAD` hidden |
| `git-pathlint --stdin` | One UTF-8 path per line, with LF or CRLF endings |
| `git-pathlint --stdin -z` | NUL-separated paths, including filenames with embedded newlines |

Add `--json` for machine-readable output. Use `--max-path 220` to set a project-specific limit of 220 UTF-16 code units including slashes, relative to the repository root. There is no default length limit because the checkout location and client settings vary.

```sh
git ls-tree -rz --name-only --full-tree HEAD | git-pathlint --stdin -z --json
```

For byte-preserving pipelines use a shell that passes native output through unchanged. The equivalent `git-pathlint --ref HEAD --json` works without a pipeline.

| Exit | Meaning |
| --- | --- |
| `0` | No findings to report |
| `1` | One or more findings |
| `2` | Invalid arguments, invalid input or a Git error. Details go to stderr. |

## JavaScript and TypeScript

```js
import { lintPaths } from 'git-pathlint';

const report = lintPaths(['README.md', 'Readme.md', 'aux.txt'], {
  baseline: ['README.md', 'aux.txt'],
  maxPath: 220,
});

console.log(report.checked);         // 3
console.log(report.existing);        // 1
console.log(report.issues[0].code);  // 'case-collision'
console.log(report.issues[0].paths); // ['README.md', 'Readme.md']
```

CommonJS works with `const { lintPaths } = require('git-pathlint')`. TypeScript declarations are included.

Pass any iterable of repository-relative file paths using `/` as the separator. Keep backslashes literal. Supply a full previous file list as `baseline` to hide existing issues. The function only inspects the supplied strings. It returns the same shape as `--json`.

- `checked` counts distinct input files.
- `existing` counts findings hidden by the baseline.
- `issues` contains objects with `code`, `paths` and a suggested fix in `message`.

## Scope

Requires Node.js 20 or newer. Git is needed for the index and revision modes. The JavaScript function and `--stdin` work without Git unless you request a Git baseline.

This is a portability check. It approximates name comparison with Unicode NFC normalization and JavaScript lowercasing. Actual filesystems differ. It checks common [Windows naming rules](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file) and [cross-platform case conflicts](https://learn.microsoft.com/en-us/azure/devops/repos/git/os-compatibility). It does not inspect import statements, file contents, symlink targets or the files inside submodules. Non-UTF-8 Git filenames produce an input error.

## License

MIT

## Support

[Sponsor this project on GitHub](https://github.com/sponsors/vjymisal0) or [buy me a coffee](https://buymeacoffee.com/vjymisal0).
