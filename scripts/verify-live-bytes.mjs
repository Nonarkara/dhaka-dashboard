/**
 * The deployed bytes must be the committed bytes.
 *
 * This used to read the working tree, so it reported green while HEAD was two
 * releases behind: production was serving a build that existed in no commit.
 * It now reads HEAD by default and refuses when the deployed file is not in
 * the repository at all.
 *
 * `--tree` reads the working tree instead. The release script uses that mode
 * for its own post-deploy stage, because the stamp it just wrote is not
 * committed until the release is recorded — see scripts/record-release.mjs.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { sha256, verifyAsset } from './lib/verify-asset.mjs';

const MODE = process.argv.includes('--tree') ? 'tree' : 'committed';
const base = process.env.ATLAS_URL || 'https://dhaka.nonarkara.org';

const FILES = [
  'index.html', 'research.html', 'theme.js', 'i18n.js', 'dhaka-landmarks.geojson',
  'dhaka-mrt.geojson', 'parliament-reference.html', 'parliament-reference.js',
  'parliament-reference.css', 'vendor/three-0.168.0/three.module.js', 'app.js',
  'walk.js', 'loader.js', 'design.js', 'forecast.js', 'instruments.js', 'collage.js',
  'people.js', 'data/ddm-source-review.json', 'data/people-manifest.json',
  'data/people-grid.json', 'data/facilities.geojson', 'dashboard.js', 'style.css',
  'dhaka-design.css', 'translations.js', 'dhaka-rivers.geojson', 'dhaka-economy.geojson',
  'dhaka-areas.json', 'data/parliament-buildings.geojson', 'data/city-height-buildings.geojson',
  'data/skyline-coverage.json', 'data/building-matches-v1.json',
  ...['BarlowSemiCondensed', 'HindSiliguri'].flatMap(f =>
    ['Regular', 'Medium', 'SemiBold'].map(w => `fonts/${f}-${w}.woff2`)),
];

/** The bytes to compare against, from the tree or from the commit. */
const expected = (file) => {
  if (MODE === 'tree') return readFileSync(new URL(`../public/${file}`, import.meta.url));
  try {
    return execFileSync('git', ['show', `HEAD:public/${file}`], { maxBuffer: 64 * 1024 * 1024 });
  } catch {
    console.error(`FAIL: public/${file} is deployed but is not committed — reasonCode: deployed-bytes-not-in-repository`);
    process.exit(1);
  }
};

for (const file of FILES) {
  const url = new URL(file === 'index.html' ? '/' : `/${file}`, base);
  await verifyAsset(url, sha256(expected(file)), { notice: console.log });
}

if (MODE === 'committed') {
  // A dirty tree next to a matching commit is worth saying out loud: the
  // operator may believe an edit is deployed when only the commit is.
  const dirty = execFileSync('git', ['status', '--porcelain', '--', ...FILES.map(f => `public/${f}`)], { encoding: 'utf8' })
    .split('\n').filter(Boolean);
  if (dirty.length) {
    console.log(`note: ${dirty.length} verified file(s) differ from HEAD in the working tree:`);
    for (const line of dirty) console.log(`  ${line}`);
  }
}

console.log(`✓ Live SHA-256 matches the ${MODE === 'tree' ? 'working tree' : 'committed'} bytes for HTML, client scripts, styles, translations and reference layers`);
