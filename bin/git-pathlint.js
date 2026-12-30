#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { parseArgs, TextDecoder } = require('node:util');
const { lintPaths } = require('../index.js');
const { version } = require('../package.json');

const help = `git-pathlint ${version}

  git-pathlint [--ref <rev> | --stdin [-z]] [--since <rev>] [--max-path <n>] [--json]

Check every path in the Git index, including staged changes, from any subdirectory.

  --ref <rev>     Inspect a commit or tree without checking it out
  --since <rev>   Hide issues already present in this commit or tree
  --stdin         Read one repository-relative path per line
  -z              With --stdin, use NUL instead of a newline
  --max-path <n>  Set a relative path limit in UTF-16 code units
  --json          Write a JSON report
  -h, --help      Show this help
  -v, --version   Print the installed version

Exit status    0 clean    1 findings    2 input or Git error`;

function git(...args) {
  try {
    return execFileSync('git', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      maxBuffer: 128 * 1024 * 1024,
    });
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Git was not found. Install Git or use --stdin.');
    if (error.code === 'ENOBUFS') throw new Error('Git output exceeded 128 MiB. Pipe paths into --stdin -z.');
    throw new Error(error.stderr?.toString().trim() || error.message);
  }
}

function decode(bytes, nul) {
  // A leading U+FEFF can be part of a real Git filename. Never replace invalid
  // bytes with U+FFFD, since that could make two distinct paths look identical.
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const text = decoder.decode(bytes);
  return text.split(nul ? '\0' : /\r?\n/).filter(Boolean);
}

function treePaths(ref) {
  if (!ref.trim() || ref.startsWith('-')) throw new Error('Expected a Git revision or tree ID.');
  // Resolve the name first. In HEAD:docs^{tree}, Git reads ^{tree} as part of the folder name.
  const object = git('rev-parse', '--verify', '--end-of-options', ref).toString().trim();
  const tree = git('rev-parse', '--verify', '--end-of-options', `${object}^{tree}`).toString().trim();
  return decode(git('ls-tree', '-r', '-z', '--full-tree', '--name-only', tree, '--'), true);
}

function indexPaths() {
  if (git('rev-parse', '--is-inside-work-tree').toString().trim() !== 'true') {
    throw new Error('No working tree. Use --ref HEAD to inspect a bare repository.');
  }
  // GIT_LITERAL_PATHSPECS would make ":/" match nothing, and an empty list passes.
  return decode(git('--no-literal-pathspecs', 'ls-files', '--cached', '--full-name', '-z', '--', ':/'), true);
}

function quote(path, code) {
  // Show the different spellings even if they render as identical glyphs.
  const escapes = code === 'unicode-collision'
    ? /[^\x20-\x7e]/g
    : /[\x7f-\x9f\u2028-\u202e\u2066-\u2069\ufeff]/g;
  return JSON.stringify(path).replace(escapes, ch =>
    '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
}

function count(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function format({ checked, existing, issues }) {
  const lines = [];
  for (const { code, paths, message } of issues) {
    lines.push(`[${code}] ${paths.map(path => quote(path, code)).join(', ')}`, `  ${message}`, '');
  }
  const hidden = existing ? ` Skipped ${count(existing, 'existing issue')}.` : '';
  lines.push(`Checked ${count(checked, 'path')}. Found ${count(issues.length, 'issue')}.${hidden}`);
  return lines.join('\n');
}

function main() {
  const { values: args } = parseArgs({
    options: {
      ref: { type: 'string' },
      since: { type: 'string' },
      stdin: { type: 'boolean' },
      z: { type: 'boolean' },
      'max-path': { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (args.help) return console.log(help);
  if (args.version) return console.log(version);
  if (args.z && !args.stdin) throw new Error('-z requires --stdin.');
  if (args.stdin && args.ref !== undefined) throw new Error('Choose either --stdin or --ref.');
  const limit = args['max-path'];
  if (limit !== undefined && (!/^[1-9]\d*$/.test(limit) || !Number.isSafeInteger(Number(limit)))) {
    throw new Error('--max-path requires a positive integer.');
  }

  const baseline = args.since === undefined ? undefined : treePaths(args.since);
  let paths;
  if (args.stdin) paths = decode(readFileSync(0), args.z);
  else if (args.ref !== undefined) paths = treePaths(args.ref);
  else paths = indexPaths();

  const result = lintPaths(paths, { baseline, maxPath: limit === undefined ? undefined : Number(limit) });
  console.log(args.json ? JSON.stringify(result) : format(result));
  process.exitCode = result.issues.length ? 1 : 0;
}

try {
  main();
} catch (error) {
  console.error(`git-pathlint: ${error.message}`);
  process.exitCode = 2;
}
