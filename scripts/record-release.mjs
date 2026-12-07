/**
 * Record a release: commit the stamp the deploy wrote, then prove the
 * deployed bytes are the committed bytes.
 *
 * The release script stamps the tree, deploys, and verifies against the tree.
 * Nothing forced the stamp into a commit, so production could serve a build
 * that existed in no commit — which is exactly what happened before this
 * script: the live site ran `dhaka-atlas-20261204-1796395747-fd8b636` while
 * HEAD still carried the previous release.
 *
 * This refuses rather than guesses:
 *   - anything dirty beyond the stamp files is refused, so an unrelated edit
 *     can never be swept into a release commit;
 *   - the stamp must be internally consistent (every stamped file names the
 *     same build);
 *   - the deployed bytes must match the commit it just created.
 *
 * Usage: node scripts/record-release.mjs [--push]
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PUSH = process.argv.includes('--push');

/** The files the build stamp rewrites. Nothing else may be committed here. */
const STAMP_FILES = [
  'public/app.js',
  'public/index.html',
  'public/parliament-reference.html',
  'public/research.html',
  'src/build-id.ts',
];

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
const refuse = (reasonCode, detail) => {
  console.error(`FAIL: release not recorded — reasonCode: ${reasonCode}`);
  if (detail) console.error(detail);
  process.exit(1);
};

const buildId = (readFileSync('src/build-id.ts', 'utf8').match(/BUILD_ID = "([^"]+)"/) || [])[1];
if (!buildId) refuse('build-id-unreadable', 'src/build-id.ts does not name a build');

// Every stamped file must name this same build, or the tree is half-stamped.
for (const file of STAMP_FILES) {
  if (!readFileSync(file, 'utf8').includes(buildId)) {
    refuse('stamp-inconsistent', `${file} does not carry ${buildId}`);
  }
}

const dirty = git('status', '--porcelain').split('\n').filter(Boolean);
const unexpected = dirty.filter(line => {
  const path = line.slice(3).trim().replace(/^"(.*)"$/, '$1');
  return !STAMP_FILES.includes(path);
});
if (unexpected.length) {
  refuse('unexpected-uncommitted-work',
    `these paths are dirty and are not part of the build stamp:\n${unexpected.map(l => `  ${l}`).join('\n')}`);
}
if (!dirty.length) {
  console.log(`Nothing to record: the tree is clean and ${buildId} is already committed.`);
  process.exit(0);
}

git('add', '--', ...STAMP_FILES);
git('commit', '-m', `Record accepted live release ${buildId}`);
const commit = git('rev-parse', '--short', 'HEAD');
console.log(`✓ Committed the stamp as ${commit} for ${buildId}`);

// The proof: what production serves is what the commit holds.
try {
  execFileSync('node', ['scripts/verify-live-bytes.mjs'], { stdio: 'inherit' });
} catch {
  refuse('deployed-bytes-differ-from-commit',
    'the stamp is committed but the deployed bytes do not match it');
}

if (PUSH) {
  git('push', 'origin', 'main');
  console.log('✓ Pushed origin/main');
}
console.log(`✓ Release ${buildId} recorded: deployed bytes are the committed bytes.`);
