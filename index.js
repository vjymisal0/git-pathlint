'use strict';

const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *$/i;
const forbidden = /[<>:"\\|?*\x00-\x1f]/;
const messages = {
  'case-collision': 'These names differ only by case. Pick one spelling or use distinct names.',
  'unicode-collision': 'These names match after Unicode normalization and case conversion. Use distinct names.',
  'file-directory': 'A file and a directory would share a name. Rename one of them.',
  'windows-reserved': 'Windows reserves this device name even with an extension. Change the part before the first dot.',
  'windows-character': 'Replace the control character or one of < > : " \\ | ? * in this name.',
  'windows-ending': 'Remove the trailing space or period for Windows compatibility.',
};

function inventory(paths) {
  if (typeof paths === 'string' || typeof paths?.[Symbol.iterator] !== 'function') {
    throw new TypeError('Expected an iterable of Git paths, such as an array of strings.');
  }
  const entries = new Set();
  let checked = 0;
  for (const file of paths) {
    if (typeof file !== 'string' || !file || file.includes('\0') ||
        /(?:^|\/)\.{0,2}(?:\/|$)/.test(file)) {
      throw new TypeError('Expected a repository-relative file path with no empty, "." or ".." components.');
    }
    if (entries.has(file)) continue;
    entries.add(file);
    checked++;
    // A trailing slash distinguishes a directory from a file of the same name.
    // Once a parent is known, all its ancestors are already in the set.
    for (let end = file.lastIndexOf('/'); end > 0; end = file.lastIndexOf('/', end - 1)) {
      const dir = file.slice(0, end + 1);
      if (entries.has(dir)) break;
      entries.add(dir);
    }
  }
  return { entries, checked };
}

function basename(path) {
  return path.slice(path.lastIndexOf('/') + 1);
}

function collisionCode(paths) {
  const directories = paths.filter(path => path.endsWith('/'));
  if (directories.length > 0) {
    if (directories.length !== paths.length) return 'file-directory';
    // Src/a/ and src/a/ already have a diagnostic for Src/ and src/.
    if (new Set(paths.map(path => basename(path.slice(0, -1)))).size === 1) return;
  }
  const lower = paths[0].toLowerCase();
  return paths.every(path => path.toLowerCase() === lower) ? 'case-collision' : 'unicode-collision';
}

function lintPaths(paths, options = {}) {
  if (options === null) throw new TypeError('Expected an options object, or nothing.');
  const { baseline, maxPath } = options;
  if (maxPath !== undefined && (!Number.isSafeInteger(maxPath) || maxPath < 1)) {
    throw new RangeError('maxPath must be a positive safe integer.');
  }
  const { entries, checked } = inventory(paths);
  const previous = baseline === undefined ? undefined : inventory(baseline).entries;
  const groups = new Map();
  const issues = [];
  let existing = 0;

  function report(code, names, message = messages[code]) {
    // Compare complete groups. A new file can collide with an unchanged one.
    if (previous && names.every(name => previous.has(name))) {
      existing++;
    } else {
      issues.push({ code, paths: names, message });
    }
  }

  for (const entry of [...entries].sort()) {
    const directory = entry.endsWith('/');
    const path = directory ? entry.slice(0, -1) : entry;
    const name = basename(path);
    const dot = name.indexOf('.');
    if (reserved.test(dot < 0 ? name : name.slice(0, dot))) report('windows-reserved', [entry]);
    if (forbidden.test(name)) report('windows-character', [entry]);
    if (/[. ]$/.test(name)) report('windows-ending', [entry]);
    if (!directory && maxPath !== undefined && path.length > maxPath) {
      report('path-length', [entry],
        `The relative path uses ${path.length} UTF-16 units. Shorten it to ${maxPath} or fewer.`);
    }
    const key = path.normalize('NFC').toLowerCase().normalize('NFC');
    const group = groups.get(key);
    // Most keys are unique. Allocate an array only when a collision occurs.
    if (group === undefined) groups.set(key, entry);
    else if (typeof group === 'string') groups.set(key, [group, entry]);
    else group.push(entry);
  }
  for (const group of groups.values()) {
    if (typeof group === 'string') continue;
    const code = collisionCode(group);
    if (code) report(code, group);
  }
  return { checked, existing, issues };
}

exports.lintPaths = lintPaths;
