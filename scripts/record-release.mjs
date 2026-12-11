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
 *   - the deployed bytes must match the commit it just created;
 *   - a release the gate did not accept is never recorded as accepted. A
 *     deploy can ship its code and still fail a later data-health stage, and
 *     the commit message must not launder that. Such a build is recorded only
 *     on an explicit `--rejected`, and the message names the outcome and the
 *     stages that failed.
 *
 * Usage: node scripts/record-release.mjs [--push] [--rejected] [--receipt <path>]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PUSH = process.argv.includes('--push');
const REJECTED = process.argv.includes('--rejected');
const RECEIPT_ARG = process.argv.indexOf('--receipt');
const RECEIPT_PATH = RECEIPT_ARG >= 0 ? process.argv[RECEIPT_ARG + 1] : null;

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

if (PUSH && git('branch', '--show-current') !== 'main') {
  refuse('wrong-release-branch', 'switch to main before recording a release for origin/main');
}

const buildId = (readFileSync('src/build-id.ts', 'utf8').match(/BUILD_ID = "([^"]+)"/) || [])[1];
if (!buildId) refuse('build-id-unreadable', 'src/build-id.ts does not name a build');

// Every stamped file must name this same build, or the tree is half-stamped.
for (const file of STAMP_FILES) {
  if (!readFileSync(file, 'utf8').includes(buildId)) {
    refuse('stamp-inconsistent', `${file} does not carry ${buildId}`);
  }
}

/**
 * The receipt of the release being recorded — the newest one unless named.
 * Without it this script could mint "accepted" for a build the gate rejected.
 */
const receiptPath = (() => {
  if (RECEIPT_PATH) return RECEIPT_PATH;
  const dir = '.wrangler/releases';
  if (!existsSync(dir)) return null;
  const newest = readdirSync(dir).sort().at(-1);
  return newest ? join(dir, newest, 'receipt.json') : null;
})();
const receipt = receiptPath && existsSync(receiptPath) ? JSON.parse(readFileSync(receiptPath, 'utf8')) : null;
if (!receipt) refuse('receipt-unreadable', `no release receipt at ${receiptPath ?? '.wrangler/releases'}`);
if (receipt.buildId !== buildId) {
  refuse('receipt-build-mismatch', `the receipt records ${receipt.buildId} but the tree is stamped ${buildId}`);
}
if (receipt.deployment !== 'deployed') {
  refuse('deployment-not-confirmed', `receipt outcome: ${receipt.outcome}`);
}
const accepted = receipt.releaseAccepted === true;
const failedStages = (receipt.failedStages || []).join(', ') || 'none named';
if (!accepted && !REJECTED) {
  refuse('release-not-accepted',
    `this release was not accepted (${receipt.outcome}; failed: ${failedStages}).\n` +
    'The code is deployed, so the deployed bytes still have to become the committed bytes — ' +
    'rerun with --rejected to record it as what it is.');
}

// The porcelain status column is two characters and a space, and an unstaged
// modification starts with a space. Trimming the whole output — as `git()`
// does — eats that leading space on the first line and turns `public/app.js`
// into `ublic/app.js`, so the file looks unrelated and the record is refused
// for the wrong reason. Read this one raw.
const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  .split('\n')
  .filter(Boolean);
const dirtyPaths = dirty.map((line) => {
  if (line.length < 4) refuse('status-unreadable', `unparsable porcelain line: ${JSON.stringify(line)}`);
  return line.slice(3).trim().replace(/^"(.*)"$/, '$1');
});
const unexpected = dirtyPaths.filter((path) => !STAMP_FILES.includes(path));
if (unexpected.length) {
  refuse('unexpected-uncommitted-work',
    `these paths are dirty and are not part of the build stamp:\n${unexpected.map(l => `  ${l}`).join('\n')}`);
}
if (!dirty.length) {
  console.log(`Nothing to record: the tree is clean and ${buildId} is already committed.`);
  process.exit(0);
}

try {
  execFileSync('node', ['scripts/verify-live-bytes.mjs', '--tree'], { stdio: 'inherit' });
} catch {
  refuse('deployed-bytes-differ-from-tree', 'the stamp remains uncommitted');
}

git('add', '--', ...STAMP_FILES);
const message = accepted
  ? `Record accepted live release ${buildId}`
  : `Record deployed build ${buildId} — release not accepted\n\n` +
    `Outcome: ${receipt.outcome}\nFailed stages: ${failedStages}\nData status: ${receipt.dataStatus ?? 'unknown'}\n\n` +
    'The deployed build failed release verification. ' +
    'This commit makes the deployed bytes the committed bytes and records the rejection rather than hiding it.';
git('commit', '-m', message);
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
  git('push', 'origin', 'HEAD:refs/heads/main');
  if (git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0] !== git('rev-parse', 'HEAD')) {
    refuse('remote-stamp-unverified', 'origin/main does not match the local release stamp');
  }
  console.log('✓ Pushed origin/main');
}
console.log(accepted
  ? `✓ Release ${buildId} recorded: deployed bytes are the committed bytes.`
  : `✓ Build ${buildId} recorded as deployed but NOT accepted (${receipt.outcome}; failed: ${failedStages}): deployed bytes are the committed bytes.`);
