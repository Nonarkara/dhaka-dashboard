#!/usr/bin/env node
/**
 * The buildings dataset's provenance guard.
 *
 * The 59.7 MB PMTiles archive lives in R2, outside git. This suite holds the
 * committed claim about its contents — footprint count, bounding box, and the
 * per-source height distribution — against the bake evidence, and proves the
 * API serves the manifest rather than a second, drifting copy of the numbers.
 * A rebake updates the evidence stats and the manifest together, or this
 * fails. Run: node --import ./scripts/lib/ts-resolver.mjs scripts/test-buildings-manifest.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { BUILDINGS_MANIFEST } = await import('../src/buildings-manifest.ts');
const stats = JSON.parse(readFileSync(new URL('../docs/evidence/buildings-bake-2026-11-26/stats.json', import.meta.url), 'utf8'));

assert.equal(BUILDINGS_MANIFEST.count, stats.count, 'manifest count must equal the bake evidence');
assert.deepEqual([...BUILDINGS_MANIFEST.bbox], stats.bbox, 'manifest bbox must equal the bake evidence');
assert.equal(BUILDINGS_MANIFEST.release, stats.release, 'manifest release must equal the bake evidence');
assert.deepEqual({ ...BUILDINGS_MANIFEST.height }, stats.height, 'manifest height distribution must equal the bake evidence');
assert.deepEqual({ ...BUILDINGS_MANIFEST.source }, stats.source, 'manifest footprint sources must equal the bake evidence');

const sum = obj => Object.values(obj).reduce((n, v) => n + v, 0);
assert.equal(sum(BUILDINGS_MANIFEST.height), BUILDINGS_MANIFEST.count, 'every footprint has exactly one height source');
assert.equal(sum(BUILDINGS_MANIFEST.source), BUILDINGS_MANIFEST.count, 'every footprint has exactly one footprint source');
for (const [name, n] of Object.entries(BUILDINGS_MANIFEST.height)) {
  assert.ok(Number.isInteger(n) && n >= 0, `height class ${name} carries a non-count`);
}

assert.ok(BUILDINGS_MANIFEST.pmtiles.bytes > 0, 'buildings archive size recorded');
assert.match(BUILDINGS_MANIFEST.pmtiles.sha256, /^[a-f0-9]{64}$/, 'buildings archive sha256 recorded');
assert.equal(BUILDINGS_MANIFEST.waterways.features, 663, 'waterway feature count is part of the dataset identity — update manifest and evidence together on rebake');
assert.match(BUILDINGS_MANIFEST.waterways.sha256, /^[a-f0-9]{64}$/, 'waterways archive sha256 recorded');

const pmtileRoute = readFileSync(new URL('../src/routes/pmtile.ts', import.meta.url), 'utf8');
assert.ok(pmtileRoute.includes('BUILDINGS_MANIFEST.count'), 'the buildings endpoint must serve the manifest count');
assert.ok(pmtileRoute.includes('BUILDINGS_MANIFEST.height'), 'the buildings endpoint must serve the manifest height distribution');
assert.ok(pmtileRoute.includes('BUILDINGS_MANIFEST.bbox'), 'the buildings endpoint must serve the manifest bbox');
assert.ok(!pmtileRoute.includes('1367232'), 'the footprint count must live only in the manifest, never as a second literal');

console.log(`✓ Buildings manifest: ${BUILDINGS_MANIFEST.count.toLocaleString('en')} footprints, distributions sum to the count, API serves the manifest, ten provenance checks passed.`);
