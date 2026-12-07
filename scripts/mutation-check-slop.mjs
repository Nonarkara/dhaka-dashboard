#!/usr/bin/env node
/**
 * Mutation check for the design-slop static lane.
 *
 * A gate that has never failed proves nothing. Each mutation below breaks one
 * thing the lane claims to hold, and the run fails unless the lane notices;
 * each control adds something the law deliberately permits, and the run fails
 * if the lane reports it. Together they pin the lane from both sides: it must
 * catch the defect, and it must not cry wolf at the cure.
 *
 * Every file is restored in a `finally`, so a failed mutation leaves the
 * working tree exactly as it found it.
 *
 *   node scripts/mutation-check-slop.mjs
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lane = join(root, 'scripts/test-design-slop.mjs');

/** Replace `from` with `to`, refusing to run unless the anchor is there once. */
const swap = (from, to) => (source) => {
  const count = source.split(from).length - 1;
  if (count !== 1) throw new Error(`anchor must appear exactly once, found ${count}: ${JSON.stringify(from.slice(0, 60))}`);
  return source.replace(from, to);
};

/** Replace every occurrence — for a claim the page states twice, attribute and body. */
const swapAll = (from, to) => (source) => {
  const count = source.split(from).length - 1;
  if (count < 1) throw new Error(`anchor not found: ${JSON.stringify(from.slice(0, 60))}`);
  return source.split(from).join(to);
};

const MUTATIONS = [
  {
    name: 'a width in viewport units is caught',
    file: 'public/style.css',
    mutate: swap('  width: 100%;\n  background: var(--bg);', '  width: 100vw;\n  background: var(--bg);'),
    expect: /SP-01/,
  },
  {
    name: 'a 100vh with no dynamic-unit fallback is caught',
    file: 'public/style.css',
    mutate: swap('  height: 100vh;\n  height: 100dvh;', '  height: 100vh;'),
    expect: /SP-08/,
  },
  {
    name: 'a focus ring removed with no restore is caught',
    file: 'public/style.css',
    mutate: swap('outline: 2px solid var(--accent); outline-offset: -2px;', 'outline: none; outline-offset: -2px;'),
    expect: /AX-03/,
  },
  {
    name: 'a headcount with no source beside it is caught',
    file: 'public/research.html',
    mutate: swapAll('(WorldPop R2025A, 2025 — a modelled count, not a census)', '(a modelled count, not a census)'),
    expect: /CP-10/,
  },
  {
    name: 'a layer number written inline is caught',
    file: 'public/dhaka-design.css',
    mutate: swap('.atlas-map-key { position:absolute; z-index:var(--z-map-key);', '.atlas-map-key { position:absolute; z-index:42;'),
    expect: /SP-05/,
  },
  {
    name: 'a recorded finding without a reason is caught',
    file: 'design/slop-baseline.json',
    mutate: swap('"reason": "The air-quality bar follows', '"reason": "   ",\n      "unused": "The air-quality bar follows'),
    expect: /recorded without a reason/,
  },
  {
    name: 'a recorded finding that has grown is caught',
    file: 'design/slop-baseline.json',
    mutate: swapAll('"evidence": "#8b5cf6",\n      "count": 1,', '"evidence": "#8b5cf6",\n      "count": 0,'),
    expect: /appear more often than the baseline/,
  },
  {
    name: 'a baseline entry that blesses nothing is caught',
    file: 'design/slop-baseline.json',
    mutate: swap('"findings": [', '"findings": [\n    { "pattern": "SP-07", "file": "public/style.css", "evidence": "repeat(9, 1fr)", "count": 1, "reason": "a planted entry" },'),
    expect: /no longer match anything/,
  },
];

const CONTROLS = [
  {
    name: 'a max-width clamp is not a bleed',
    file: 'public/style.css',
    mutate: swap('  width: 100%;\n  background: var(--bg);\n  overflow: hidden;\n}', '  width: 100%;\n  background: var(--bg);\n  overflow: hidden;\n  max-width: calc(100vw - 20px);\n}'),
  },
  {
    name: 'the prescribed 100vh fallback pair is not a finding',
    file: 'public/dhaka-design.css',
    mutate: swap('.people-health { background:#72c696; }', '.people-health { background:#72c696; height: 100vh; height: 100dvh; }'),
  },
  {
    name: 'an outline reset under a restoring rule is not a removal',
    file: 'public/style.css',
    mutate: swap('.atlas-loading-screen { padding: 20px;', '.atlas-loading-screen { outline: none; padding: 20px;'),
  },
  {
    name: 'a sourced headcount is not a finding',
    file: 'public/research.html',
    mutate: swapAll('with two rendered gates that measure the page itself.', 'with two rendered gates that measure the page itself. About 2.4 million people (WorldPop 2025) live in the grid.'),
  },
];

const run = () => {
  const result = spawnSync(process.execPath, [lane], { cwd: root, encoding: 'utf8' });
  return { status: result.status ?? 1, output: `${result.stdout || ''}${result.stderr || ''}` };
};

let failures = 0;
const record = (ok, name, detail) => {
  if (!ok) failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : `\n      ${detail}`}`);
};

console.log('==> Design-slop mutation check');
console.log('  mutations — the lane must fail:');
for (const mutation of MUTATIONS) {
  const path = join(root, mutation.file);
  const backup = `${path}.mutation-backup`;
  copyFileSync(path, backup);
  try {
    writeFileSync(path, mutation.mutate(readFileSync(path, 'utf8')));
    const { status, output } = run();
    const caught = status !== 0 && mutation.expect.test(output);
    record(caught, mutation.name, `exit ${status}; expected ${mutation.expect} in:\n${output.split('\n').slice(0, 12).join('\n')}`);
  } finally {
    copyFileSync(backup, path);
    rmSync(backup, { force: true });
  }
}

console.log('  controls — the lane must stay green:');
for (const control of CONTROLS) {
  const path = join(root, control.file);
  const backup = `${path}.mutation-backup`;
  copyFileSync(path, backup);
  try {
    writeFileSync(path, control.mutate(readFileSync(path, 'utf8')));
    const { status, output } = run();
    record(status === 0, control.name, `exit ${status}:\n${output.split('\n').slice(0, 12).join('\n')}`);
  } finally {
    copyFileSync(backup, path);
    rmSync(backup, { force: true });
  }
}

// The tree must be exactly as it was found, or the check proved nothing.
const { status } = run();
if (status !== 0) {
  failures++;
  console.log('  ✗ the lane is not green after the mutations were reverted');
}

console.log(failures === 0
  ? `✓ Design-slop mutation check: ${MUTATIONS.length} mutations caught, ${CONTROLS.length} controls clean, tree restored`
  : `✗ Design-slop mutation check: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
