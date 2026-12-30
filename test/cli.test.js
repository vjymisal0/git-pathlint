'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, dirname, resolve } = require('node:path');

const bin = require.resolve('../bin/git-pathlint.js');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));

function run(args, input = '', cwd = tmpdir()) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    input, cwd, env, encoding: 'utf8', windowsHide: true,
  });
  if (result.error) throw result.error;
  return result;
}

function fixture(t, bare = false) {
  const root = resolve(tmpdir());
  const cwd = mkdtempSync(join(root, 'git-pathlint-test-'));
  t.after(() => {
    assert.equal(dirname(cwd), root);
    rmSync(cwd, { recursive: true, force: true });
  });
  function git(args, input) {
    return execFileSync('git', args, { input, cwd, env, encoding: 'utf8', windowsHide: true }).trim();
  }
  git(['init', '-q', ...(bare ? ['--bare'] : [])]);
  // Construct a Git tree directly so the test works on case-insensitive disks.
  function tree(names) {
    const blob = git(['hash-object', '-w', '--stdin'], 'fixture\n');
    const records = names.map(name => `100644 blob ${blob}\t${name}\0`);
    return git(['mktree', '-z'], records.join(''));
  }
  return { cwd, git, tree };
}

test('supports help and version outside a repository', () => {
  const help = run(['-h']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--since/);
  assert.equal(run(['--version']).stdout.trim(), require('../package.json').version);
});

test('accepts CRLF, preserves spaces and produces machine-readable output', () => {
  const result = run(['--stdin', '--json'], 'notes.md\r\nx \r\nx \r\n');
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const report = JSON.parse(result.stdout);
  assert.equal(report.checked, 2);
  assert.deepEqual(report.issues[0].paths, ['x ']);
  assert.equal(report.issues[0].code, 'windows-ending');
});

test('handles NUL-separated paths with embedded newlines and a leading BOM', () => {
  const result = run(['--stdin', '-z', '--json'], '\ufeffa\nb\0normal\0');
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.checked, 2);
  assert.deepEqual(report.issues[0].paths, ['\ufeffa\nb']);
});

test('makes invisible differences readable in the terminal', () => {
  const result = run(['--stdin', '-z'], 'café\0cafe\u0301\0foo\nbar\0');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /"foo\\nbar"/);
  assert.match(result.stdout, /"cafe\\u0301", "caf\\u00e9"/);
  assert.match(result.stdout, /Checked 3 paths. Found 2 issues/);
});

test('returns zero on a clean report and supports the path budget', () => {
  const paths = 'a/b\nc\n';
  const result = run(['--stdin', '--max-path', '3', '--json'], paths);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), { checked: 2, existing: 0, issues: [] });
  const over = run(['--stdin', '--max-path=2'], paths);
  assert.equal(over.status, 1);
  assert.match(over.stdout, /path-length/);
});

test('invalid UTF-8, paths, revisions and arguments fail without a clean report', () => {
  for (const [args, input] of [
    [['--stdin'], Buffer.from([0xff])], [['--stdin'], '../a\n'], [['-z']], [['--unknown']],
    [['--max-path', '0']], [['--max-path=1e3']], [['--stdin', '--ref', 'HEAD']],
    [['--ref=--help']], [['--since=']], [['--ref', 'git-pathlint-nonexistent-ref']],
  ]) {
    const result = run([...args, '--json'], input);
    assert.equal(result.status, 2, JSON.stringify(args));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^git-pathlint: /);
  }
});

test('checks the full staged index from a subdirectory and ignores untracked files', t => {
  const { cwd, git } = fixture(t);
  const sub = join(cwd, 'sub');
  mkdirSync(sub);
  writeFileSync(join(cwd, 'longfile.txt'), 'fixture');
  writeFileSync(join(sub, 'file'), 'fixture');
  git(['add', '--', 'longfile.txt', 'sub/file']);
  writeFileSync(join(sub, 'untracked.txt'), 'fixture');
  const result = run(['--json', '--max-path', '8'], '', sub);
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.checked, 2);
  assert.deepEqual(report.issues.map(i => i.paths), [['longfile.txt']]);
});

test('compares complete Git trees without requiring a checkout', t => {
  const { cwd, tree, git } = fixture(t, true);
  const base = tree(['Icon.js', 'old', 'OLD']);
  const head = tree(['Icon.js', 'icon.js', 'old', 'OLD']);
  const commit = git(['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    'commit-tree', head, '-m', 'Fixture']);
  git(['update-ref', 'HEAD', commit]);
  const result = run(['--ref', 'HEAD', '--since', base, '--json'], '', cwd);
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.checked, 4);
  assert.equal(report.existing, 1);
  assert.deepEqual(report.issues.map(i => i.paths), [['Icon.js', 'icon.js']]);
  assert.equal(run(['--ref', head, '--since', head], '', cwd).status, 0);
  assert.equal(run([], '', cwd).status, 2);
});

test('reads the whole index when Git is set to treat pathspecs literally', t => {
  const { cwd, git, tree } = fixture(t);
  git(['read-tree', tree(['Icon.js', 'icon.js'])]);
  const result = spawnSync(process.execPath, [bin, '--json'], {
    cwd, env: { ...env, GIT_LITERAL_PATHSPECS: '1' }, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(JSON.parse(result.stdout).checked, 2);
});

test('accepts a folder of a commit as a tree', t => {
  const { cwd, git, tree } = fixture(t, true);
  const docs = tree(['Icon.js', 'icon.js']);
  const root = git(['mktree', '-z'], `040000 tree ${docs}\tdocs\0`);
  const commit = git(['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    'commit-tree', root, '-m', 'Fixture']);
  git(['update-ref', 'HEAD', commit]);
  const result = run(['--ref', 'HEAD:docs', '--json'], '', cwd);
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).issues.map(i => i.paths), [['Icon.js', 'icon.js']]);
  assert.equal(run(['--ref', 'HEAD:docs', '--since', 'HEAD:docs'], '', cwd).status, 0);
  assert.equal(run(['--ref', 'HEAD:docs/Icon.js'], '', cwd).status, 2);
});
