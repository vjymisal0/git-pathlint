'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { lintPaths } = require('..');

function findings(paths, options) {
  return lintPaths(paths, options).issues.map(({ code, paths }) => [code, ...paths]);
}

test('counts only distinct files and accepts generators', () => {
  function* paths() {
    yield '.github/workflows/ci.yml';
    yield '.github/workflows/ci.yml';
    yield 'src/main.ts';
    yield 'test/main.ts';
  }
  assert.deepEqual(lintPaths(paths()), { checked: 3, issues: [], existing: 0 });
  assert.deepEqual(lintPaths([]), { checked: 0, issues: [], existing: 0 });
});

test('groups all spellings once, in a deterministic order', () => {
  const paths = ['src/file', 'src/File', 'src/FILE', 'src/File', 'other/file'];
  const before = [...paths];
  const expected = [['case-collision', 'src/FILE', 'src/File', 'src/file']];
  assert.deepEqual(findings(paths), expected);
  assert.deepEqual(paths, before);
  assert.deepEqual(findings(paths.reverse()), expected);
});

test('checks implied directories without repeating the same ancestor conflict', () => {
  assert.deepEqual(findings(['Web/lib/pkg/a', 'web/lib/pkg/b', 'web/lib/pkg/c']), [
    ['case-collision', 'Web/', 'web/'],
  ]);
  assert.deepEqual(findings(['Web/lib/a', 'web/Lib/A']), [
    ['case-collision', 'Web/', 'web/'],
    ['case-collision', 'Web/lib/', 'web/Lib/'],
    ['case-collision', 'Web/lib/a', 'web/Lib/A'],
  ]);
});

test('distinguishes files from directories in both input orders', () => {
  assert.deepEqual(findings(['DATA', 'data/map.json']), [['file-directory', 'DATA', 'data/']]);
  assert.deepEqual(findings(['data/map.json', 'data']), [['file-directory', 'data', 'data/']]);
});

test('matches canonical Unicode equivalents without merging unrelated accents', () => {
  assert.deepEqual(findings(['café', 'cafe\u0301', 'cafe']), [
    ['unicode-collision', 'cafe\u0301', 'café'],
  ]);
  assert.deepEqual(findings(['CAFÉ/one', 'cafe\u0301/two']), [
    ['unicode-collision', 'CAFÉ/', 'cafe\u0301/'],
  ]);
  assert.deepEqual(findings(['Résumé', 'resume', 'ﬁle', 'file']), []);
});

test('flags Windows device stems with extensions, spaces and superscript digits', () => {
  for (const stem of ['CoN', 'PRN', 'AUX', 'NUL', 'lpt1', 'COM9', 'COM¹', 'LPT²', 'com³', 'nul ']) {
    const path = `docs/${stem}.tar.gz`;
    assert.deepEqual(findings([path]), [['windows-reserved', path]]);
  }
  assert.deepEqual(findings(['.con', 'conifer', 'auxiliary.js', 'com10.log', 'LPT0', 'null']), []);
});

test('reports a bad directory once regardless of how many files it contains', () => {
  assert.deepEqual(findings(['aux/a', 'aux/b', 'aux/c/docs']), [['windows-reserved', 'aux/']]);
});

test('flags invalid Windows characters, controls and endings without trimming', () => {
  for (const ch of '<>:"\\|?*\x01\t\n\x1f') {
    const path = 'dir/a' + ch + 'b';
    assert.deepEqual(findings([path]), [['windows-character', path]]);
  }
  assert.deepEqual(findings(['sub./file', 'file ', 'file.txt', 'a b']), [
    ['windows-ending', 'file '],
    ['windows-ending', 'sub./'],
  ]);
});

test('measures a user-supplied budget in UTF-16 code units, including slashes', () => {
  assert.deepEqual(findings(['a/🚀'], { maxPath: 4 }), []);
  assert.deepEqual(findings(['a/🚀'], { maxPath: 3 }), [['path-length', 'a/🚀']]);
  assert.deepEqual(findings(['a'.repeat(320)]), []);
});

test('suppresses existing issues but checks additions against the entire snapshot', () => {
  const baseline = ['readme', 'icon', 'ICON', 'con/intro'];
  const paths = [...baseline, 'README', 'con/new'];
  const result = lintPaths(paths, { baseline: new Set(baseline) });
  assert.equal(result.checked, 6);
  assert.equal(result.existing, 2);
  assert.deepEqual(result.issues.map(i => i.paths), [['README', 'readme']]);
});

test('reducing a collision group does not add a new problem, expanding one does', () => {
  const baseline = ['log', 'Log', 'LOG'];
  assert.deepEqual(findings(['log', 'LOG'], { baseline }), []);
  assert.deepEqual(findings(['log', 'LOG', 'lOg'], { baseline }), [
    ['case-collision', 'LOG', 'lOg', 'log'],
  ]);
  assert.deepEqual(findings(['log', 'LOG/file.txt'], { baseline }), [
    ['file-directory', 'LOG/', 'log'],
  ]);
});

test('rejects invalid input instead of silently converting paths', () => {
  for (const paths of [undefined, null, 'file', {}, [42], [''], ['.'], ['/root'], ['a/..'],
    ['dir//file'], ['../file'], ['file/'], ['./file'], ['dir/./file'], ['dir/a\0b']]) {
    assert.throws(() => lintPaths(paths), TypeError);
  }
  for (const maxPath of [0, -1, 2.5, '42', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => lintPaths([], { maxPath }), RangeError);
  }
});

test('names the problem when the options are null', () => {
  assert.throws(() => lintPaths([], null), { name: 'TypeError', message: /^Expected an options object/ });
  assert.equal(lintPaths(['a'], undefined).checked, 1);
});
